"""DataSage AI API server."""

from __future__ import annotations

import os
import time
import uuid
from dataclasses import dataclass, field
from pathlib import Path

import pandas as pd
from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from . import ai, analysis

MAX_UPLOAD_BYTES = 25 * 1024 * 1024
MAX_DATASETS = 20
SAMPLE_FILE = Path(__file__).parent / "sample_data" / "sales.csv"
FRONTEND_DIST = Path(os.environ.get("DATASAGE_FRONTEND_DIST", Path(__file__).resolve().parents[2] / "Frontend" / "dist"))

app = FastAPI(title="DataSage AI", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=os.environ.get("DATASAGE_CORS_ORIGINS", "http://localhost:5173").split(","),
    allow_methods=["*"],
    allow_headers=["*"],
)


@dataclass
class Dataset:
    id: str
    name: str
    df: pd.DataFrame
    profile: dict
    created: float = field(default_factory=time.time)
    ai_report: str | None = None


# Datasets live in memory: restarting the server clears them.
DATASETS: dict[str, Dataset] = {}


def _store(name: str, df: pd.DataFrame) -> Dataset:
    if len(DATASETS) >= MAX_DATASETS:
        oldest = min(DATASETS.values(), key=lambda d: d.created)
        DATASETS.pop(oldest.id, None)
    ds = Dataset(id=uuid.uuid4().hex[:12], name=name, df=df, profile=analysis.profile(df))
    DATASETS[ds.id] = ds
    return ds


def _get(dataset_id: str) -> Dataset:
    ds = DATASETS.get(dataset_id)
    if ds is None:
        raise HTTPException(404, "Dataset not found. It may have expired; upload it again.")
    return ds


def _payload(ds: Dataset) -> dict:
    return {"id": ds.id, "name": ds.name, **ds.profile}


@app.get("/api/health")
def health() -> dict:
    has_key = bool(os.environ.get("ANTHROPIC_API_KEY") or os.environ.get("ANTHROPIC_AUTH_TOKEN"))
    return {"status": "ok", "ai_key_configured": has_key, "model": ai.MODEL}


@app.post("/api/upload")
async def upload(file: UploadFile = File(...)) -> dict:
    content = await file.read(MAX_UPLOAD_BYTES + 1)
    if len(content) > MAX_UPLOAD_BYTES:
        raise HTTPException(413, "File is larger than 25 MB.")
    try:
        df = analysis.load_table(file.filename or "upload.csv", content)
    except analysis.DatasetError as exc:
        raise HTTPException(400, str(exc)) from exc
    return _payload(_store(file.filename or "upload.csv", df))


@app.post("/api/sample")
def load_sample() -> dict:
    df = analysis.load_table(SAMPLE_FILE.name, SAMPLE_FILE.read_bytes())
    return _payload(_store("sample_sales.csv", df))


@app.get("/api/datasets/{dataset_id}")
def get_dataset(dataset_id: str) -> dict:
    return _payload(_get(dataset_id))


@app.get("/api/datasets/{dataset_id}/scatter")
def scatter(dataset_id: str, x: str, y: str) -> dict:
    ds = _get(dataset_id)
    try:
        return {"points": analysis.scatter(ds.df, x, y)}
    except analysis.DatasetError as exc:
        raise HTTPException(400, str(exc)) from exc


@app.get("/api/datasets/{dataset_id}/group")
def group(dataset_id: str, by: str, value: str, agg: str = "mean") -> dict:
    ds = _get(dataset_id)
    try:
        return {"data": analysis.group_summary(ds.df, by, value, agg)}
    except analysis.DatasetError as exc:
        raise HTTPException(400, str(exc)) from exc


@app.post("/api/datasets/{dataset_id}/insights")
def ai_insights(dataset_id: str) -> dict:
    ds = _get(dataset_id)
    if ds.ai_report is None:
        try:
            ds.ai_report = ai.insights(ds.name, ds.df, ds.profile)
        except ai.AIUnavailable as exc:
            raise HTTPException(503, str(exc)) from exc
    return {"report": ds.ai_report}


class ChatTurn(BaseModel):
    role: str
    content: str


class AskRequest(BaseModel):
    question: str = Field(min_length=1, max_length=2000)
    history: list[ChatTurn] = []


@app.post("/api/datasets/{dataset_id}/ask")
def ask(dataset_id: str, body: AskRequest) -> dict:
    ds = _get(dataset_id)
    try:
        answer = ai.ask(ds.name, ds.df, ds.profile, body.question, [t.model_dump() for t in body.history])
    except ai.AIUnavailable as exc:
        raise HTTPException(503, str(exc)) from exc
    return {"answer": answer}


# Serve the built React app (Frontend/dist) when it exists, so one server runs the whole site.
if FRONTEND_DIST.is_dir():
    app.mount("/assets", StaticFiles(directory=FRONTEND_DIST / "assets"), name="assets")

    @app.get("/{path:path}", include_in_schema=False)
    def spa(path: str) -> FileResponse:
        target = (FRONTEND_DIST / path).resolve()
        if path and target.is_file() and FRONTEND_DIST.resolve() in target.parents:
            return FileResponse(target)
        return FileResponse(FRONTEND_DIST / "index.html")
