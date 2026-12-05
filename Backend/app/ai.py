"""Claude-powered features: written insights and questions about the data."""

from __future__ import annotations

import json
import os

import anthropic
import pandas as pd

MODEL = os.environ.get("DATASAGE_MODEL", "claude-opus-5-5")
# Send the whole table when it is this small; otherwise send a sample.
FULL_TABLE_CHARS = 120_000
SAMPLE_ROWS = 300

SYSTEM_PROMPT = """You are DataSage, a careful data analyst inside a web app.
The user has uploaded a table. You receive a statistical profile of every column
and either the full table as CSV or a random sample of its rows (the message says which).

Answer in clear, plain language a non-expert can follow. Use short paragraphs or bullet
lists in Markdown. Quote concrete numbers from the profile. If an answer depends on rows
you were not given (because only a sample was sent), say that the figure is an estimate
from the sample. Never invent columns or values. If the data cannot answer the question,
say so and suggest what data would."""

_client: anthropic.Anthropic | None = None


class AIUnavailable(RuntimeError):
    pass


def client() -> anthropic.Anthropic:
    global _client
    if _client is None:
        _client = anthropic.Anthropic()
    return _client


def _context(name: str, df: pd.DataFrame, profile: dict) -> str:
    compact = {
        "summary": profile["summary"],
        "columns": [
            {k: v for k, v in col.items() if k != "chart"} | {"distribution": col["chart"]["data"][:12]}
            for col in profile["columns"]
        ],
        "top_correlations": profile["correlations"]["top_pairs"],
    }
    csv_full = df.to_csv(index=False)
    if len(csv_full) <= FULL_TABLE_CHARS:
        table_note, table = "the FULL table", csv_full
    else:
        sample = df.sample(min(SAMPLE_ROWS, len(df)), random_state=0)
        table_note = f"a random SAMPLE of {len(sample)} of {len(df):,} rows"
        table = sample.to_csv(index=False)
    return (
        f"Dataset file: {name}\n\n"
        f"<profile>\n{json.dumps(compact, default=str)}\n</profile>\n\n"
        f"Below is {table_note} as CSV.\n<table>\n{table}\n</table>"
    )


def _ask_claude(messages: list[dict]) -> str:
    try:
        response = client().beta.messages.create(
            model=MODEL,
            max_tokens=16000,
            system=SYSTEM_PROMPT,
            messages=messages,
            output_config={"effort": "medium"},
            betas=["server-side-fallback-2026-07-01"],
            fallbacks="default",
        )
    except anthropic.AuthenticationError as exc:
        raise AIUnavailable("The Anthropic API key is missing or invalid. Set ANTHROPIC_API_KEY on the server.") from exc
    except anthropic.RateLimitError as exc:
        raise AIUnavailable("The AI service is busy (rate limit). Try again in a minute.") from exc
    except anthropic.APIStatusError as exc:
        raise AIUnavailable(f"The AI service returned an error ({exc.status_code}).") from exc
    except anthropic.APIConnectionError as exc:
        raise AIUnavailable("Could not reach the AI service.") from exc
    except (anthropic.AnthropicError, TypeError) as exc:
        # The SDK raises TypeError before sending anything when no credentials can be resolved.
        raise AIUnavailable("AI is not configured. Set ANTHROPIC_API_KEY on the server.") from exc

    if response.stop_reason == "refusal":
        raise AIUnavailable("The AI declined to answer this request.")
    text = "".join(block.text for block in response.content if block.type == "text").strip()
    if not text:
        raise AIUnavailable("The AI returned an empty answer.")
    return text


def insights(name: str, df: pd.DataFrame, profile: dict) -> str:
    prompt = (
        _context(name, df, profile)
        + "\n\nWrite an analysis report for this dataset with these Markdown sections: "
        "**What this data is**, **Key findings** (4-6 bullets with numbers), "
        "**Data quality issues**, and **Suggested next analyses** (3 bullets). Keep it under 400 words."
    )
    return _ask_claude([{"role": "user", "content": prompt}])


def ask(name: str, df: pd.DataFrame, profile: dict, question: str, history: list[dict]) -> str:
    # The data context goes in the first user turn so the conversation stays a stable prefix.
    messages: list[dict] = [
        {"role": "user", "content": _context(name, df, profile) + "\n\nI will ask questions about this data."},
        {"role": "assistant", "content": "Understood. Ask me anything about this dataset."},
    ]
    for turn in history[-10:]:
        if turn.get("role") in ("user", "assistant") and isinstance(turn.get("content"), str):
            messages.append({"role": turn["role"], "content": turn["content"]})
    messages.append({"role": "user", "content": question})
    return _ask_claude(messages)
