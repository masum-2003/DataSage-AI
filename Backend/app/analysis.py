"""Dataset loading and profiling with pandas.

Everything here is deterministic: it turns an uploaded table into the numbers,
chart data and rule-based insights the website shows. The AI layer (ai.py)
builds on top of this profile.
"""

from __future__ import annotations

import io
import math
from typing import Any

import numpy as np
import pandas as pd

MAX_ROWS = 200_000
PREVIEW_ROWS = 50
HIST_BINS = 12
TOP_VALUES = 10
SCATTER_POINTS = 800


class DatasetError(ValueError):
    """Raised when an uploaded file cannot be read as a table."""


def load_table(filename: str, content: bytes) -> pd.DataFrame:
    name = filename.lower()
    try:
        if name.endswith(".csv") or name.endswith(".txt"):
            df = _read_csv(content)
        elif name.endswith(".tsv"):
            df = _read_csv(content, sep="\t")
        elif name.endswith((".xlsx", ".xls")):
            df = pd.read_excel(io.BytesIO(content))
        elif name.endswith(".json"):
            df = pd.read_json(io.BytesIO(content))
        else:
            raise DatasetError("Unsupported file type. Upload a CSV, TSV, Excel or JSON file.")
    except DatasetError:
        raise
    except Exception as exc:  # pandas raises many different parser errors
        raise DatasetError(f"Could not read the file: {exc}") from exc

    if df.empty or len(df.columns) == 0:
        raise DatasetError("The file has no data rows.")
    if len(df) > MAX_ROWS:
        raise DatasetError(f"The file has {len(df):,} rows; the limit is {MAX_ROWS:,}.")

    df.columns = _unique_column_names(df.columns)
    return _parse_dates(df)


def _read_csv(content: bytes, sep: str | None = None) -> pd.DataFrame:
    for encoding in ("utf-8-sig", "utf-16", "latin-1"):
        try:
            return pd.read_csv(io.BytesIO(content), sep=sep, engine="python", encoding=encoding)
        except UnicodeError:
            continue
    raise DatasetError("Could not detect the file's text encoding.")


def _unique_column_names(columns: pd.Index) -> list[str]:
    seen: dict[str, int] = {}
    result = []
    for i, col in enumerate(columns):
        name = str(col).strip() or f"column_{i + 1}"
        if name in seen:
            seen[name] += 1
            name = f"{name}_{seen[name]}"
        else:
            seen[name] = 0
        result.append(name)
    return result


def _parse_dates(df: pd.DataFrame) -> pd.DataFrame:
    """Convert text columns that look like dates into datetime columns."""
    for col in df.columns:
        series = df[col]
        if series.dtype != object and not pd.api.types.is_string_dtype(series):
            continue
        sample = series.dropna().astype(str).head(200)
        if sample.empty or not sample.str.contains(r"\d{1,4}[-/.]\d{1,2}", regex=True).mean() > 0.8:
            continue
        parsed = pd.to_datetime(series, errors="coerce", format="mixed")
        if parsed.notna().sum() >= 0.9 * series.notna().sum():
            df[col] = parsed
    return df


def column_kind(series: pd.Series) -> str:
    if pd.api.types.is_bool_dtype(series):
        return "categorical"
    if pd.api.types.is_numeric_dtype(series):
        return "numeric"
    if pd.api.types.is_datetime64_any_dtype(series):
        return "datetime"
    non_null = series.dropna()
    if non_null.empty:
        return "categorical"
    unique_ratio = non_null.nunique() / len(non_null)
    avg_len = non_null.astype(str).str.len().mean()
    if unique_ratio > 0.5 and avg_len > 30:
        return "text"
    return "categorical"


def _num(value: Any) -> float | int | None:
    """Make a value JSON-safe (no NaN/inf, no numpy types)."""
    if value is None:
        return None
    if isinstance(value, (np.integer,)):
        return int(value)
    if isinstance(value, (np.floating, float)):
        if math.isnan(value) or math.isinf(value):
            return None
        return round(float(value), 4)
    return value


def _cell(value: Any) -> Any:
    if value is None or (isinstance(value, float) and math.isnan(value)):
        return None
    if value is pd.NaT:
        return None
    if isinstance(value, pd.Timestamp):
        return value.isoformat()
    if isinstance(value, (np.integer, np.floating)):
        return _num(value)
    if isinstance(value, np.bool_):
        return bool(value)
    return value if isinstance(value, (int, float, str, bool)) else str(value)


def _numeric_profile(series: pd.Series) -> dict[str, Any]:
    s = series.dropna().astype(float)
    stats: dict[str, Any] = {
        "mean": _num(s.mean()),
        "median": _num(s.median()),
        "std": _num(s.std()),
        "min": _num(s.min()),
        "max": _num(s.max()),
        "q1": _num(s.quantile(0.25)),
        "q3": _num(s.quantile(0.75)),
        "skew": _num(s.skew()) if len(s) > 2 else None,
    }
    iqr = (stats["q3"] or 0) - (stats["q1"] or 0)
    outliers = 0
    if iqr > 0:
        low, high = stats["q1"] - 1.5 * iqr, stats["q3"] + 1.5 * iqr
        outliers = int(((s < low) | (s > high)).sum())
    stats["outliers"] = outliers

    chart = []
    if not s.empty:
        if s.nunique() <= HIST_BINS:
            counts = s.value_counts().sort_index()
            chart = [{"label": _fmt(v), "count": int(c)} for v, c in counts.items()]
        else:
            counts, edges = np.histogram(s, bins=HIST_BINS)
            chart = [
                {"label": f"{_fmt(edges[i])}–{_fmt(edges[i + 1])}", "count": int(c)}
                for i, c in enumerate(counts)
            ]
    return {"stats": stats, "chart": {"type": "histogram", "data": chart}}


def _fmt(value: float) -> str:
    value = float(value)
    if value.is_integer():
        return f"{int(value):,}"
    if abs(value) >= 100:
        return f"{value:,.0f}"
    return f"{value:.2f}"


def _categorical_profile(series: pd.Series) -> dict[str, Any]:
    counts = series.dropna().astype(str).value_counts()
    top = counts.head(TOP_VALUES)
    data = [{"label": str(k), "count": int(v)} for k, v in top.items()]
    other = int(counts.iloc[TOP_VALUES:].sum()) if len(counts) > TOP_VALUES else 0
    if other:
        data.append({"label": "Other", "count": other})
    return {
        "stats": {"top": str(top.index[0]) if len(top) else None, "top_count": int(top.iloc[0]) if len(top) else 0},
        "chart": {"type": "bar", "data": data},
    }


def _datetime_profile(series: pd.Series) -> dict[str, Any]:
    s = series.dropna()
    stats = {"min": _cell(s.min()) if len(s) else None, "max": _cell(s.max()) if len(s) else None}
    chart = []
    if len(s):
        span_days = (s.max() - s.min()).days
        freq = "D" if span_days <= 62 else "MS" if span_days <= 365 * 4 else "YS"
        grouped = s.dt.to_period({"D": "D", "MS": "M", "YS": "Y"}[freq]).value_counts().sort_index()
        chart = [{"label": str(p), "count": int(c)} for p, c in grouped.items()]
    return {"stats": stats, "chart": {"type": "timeline", "data": chart}}


def profile(df: pd.DataFrame) -> dict[str, Any]:
    rows = len(df)
    columns = []
    for col in df.columns:
        series = df[col]
        kind = column_kind(series)
        missing = int(series.isna().sum())
        entry: dict[str, Any] = {
            "name": col,
            "kind": kind,
            "dtype": str(series.dtype),
            "missing": missing,
            "missing_pct": round(100 * missing / rows, 2) if rows else 0,
            "unique": int(series.nunique(dropna=True)),
        }
        if kind == "numeric":
            entry.update(_numeric_profile(series))
        elif kind == "datetime":
            entry.update(_datetime_profile(series))
        else:
            entry.update(_categorical_profile(series))
        columns.append(entry)

    total_cells = rows * len(df.columns)
    missing_cells = int(df.isna().sum().sum())
    duplicates = int(df.duplicated().sum())
    correlations = _correlations(df)

    summary = {
        "rows": rows,
        "columns": len(df.columns),
        "missing_cells": missing_cells,
        "missing_pct": round(100 * missing_cells / total_cells, 2) if total_cells else 0,
        "duplicate_rows": duplicates,
        "numeric_columns": sum(1 for c in columns if c["kind"] == "numeric"),
        "categorical_columns": sum(1 for c in columns if c["kind"] == "categorical"),
        "datetime_columns": sum(1 for c in columns if c["kind"] == "datetime"),
        "text_columns": sum(1 for c in columns if c["kind"] == "text"),
        "memory_kb": round(df.memory_usage(deep=True).sum() / 1024, 1),
    }

    return {
        "summary": summary,
        "columns": columns,
        "correlations": correlations,
        "insights": rule_insights(summary, columns, correlations),
        "preview": {
            "columns": list(df.columns),
            "rows": [[_cell(v) for v in row] for row in df.head(PREVIEW_ROWS).itertuples(index=False)],
        },
    }


def _correlations(df: pd.DataFrame) -> dict[str, Any]:
    numeric = df.select_dtypes(include="number")
    numeric = numeric.loc[:, numeric.nunique() > 1]
    if numeric.shape[1] < 2:
        return {"columns": list(numeric.columns), "matrix": [], "top_pairs": []}
    corr = numeric.corr()
    cols = list(corr.columns)[:12]
    matrix = [[_num(corr.loc[a, b]) for b in cols] for a in cols]
    pairs = []
    all_cols = list(corr.columns)
    for i, a in enumerate(all_cols):
        for b in all_cols[i + 1 :]:
            value = corr.loc[a, b]
            if not pd.isna(value):
                pairs.append({"a": a, "b": b, "r": _num(value)})
    pairs.sort(key=lambda p: abs(p["r"]), reverse=True)
    return {"columns": cols, "matrix": matrix, "top_pairs": pairs[:8]}


def rule_insights(summary: dict, columns: list[dict], correlations: dict) -> list[dict[str, str]]:
    """Plain, explainable findings that need no AI."""
    insights: list[dict[str, str]] = []

    def add(level: str, title: str, detail: str) -> None:
        insights.append({"level": level, "title": title, "detail": detail})

    if summary["duplicate_rows"]:
        add("warning", "Duplicate rows",
            f"{summary['duplicate_rows']:,} rows are exact duplicates of another row.")

    for col in columns:
        if col["missing_pct"] >= 50:
            add("warning", f"'{col['name']}' is mostly empty",
                f"{col['missing_pct']}% of its values are missing.")
        elif col["missing_pct"] >= 5:
            add("info", f"Missing values in '{col['name']}'",
                f"{col['missing']:,} values ({col['missing_pct']}%) are missing.")

        if col["kind"] == "numeric":
            stats = col["stats"]
            if stats.get("outliers", 0) >= max(1, 0.01 * summary["rows"]):
                add("info", f"Outliers in '{col['name']}'",
                    f"{stats['outliers']:,} values fall outside 1.5×IQR of the middle half.")
            skew = stats.get("skew")
            if skew is not None and abs(skew) >= 1:
                side = "right (a long tail of large values)" if skew > 0 else "left (a long tail of small values)"
                add("info", f"'{col['name']}' is skewed",
                    f"Skewness is {skew:.2f}: the distribution leans {side}. The median "
                    f"({_fmt(stats['median'])}) may describe it better than the mean ({_fmt(stats['mean'])}).")
        if col["unique"] == 1 and summary["rows"] > 1:
            add("info", f"'{col['name']}' has one value", "Every row has the same value, so it carries no information.")
        if col["kind"] == "categorical" and col["unique"] == summary["rows"] and summary["rows"] > 20:
            add("info", f"'{col['name']}' looks like an ID", "Every value is unique.")

    for pair in correlations["top_pairs"]:
        r = pair["r"]
        if r is not None and abs(r) >= 0.7:
            direction = "rise together" if r > 0 else "move in opposite directions"
            add("success", f"Strong link: '{pair['a']}' and '{pair['b']}'",
                f"Correlation r = {r:.2f}: they {direction}. Correlation does not prove cause.")

    if not insights:
        add("success", "Clean dataset", "No missing values, duplicates or unusual distributions were found.")
    return insights


def scatter(df: pd.DataFrame, x: str, y: str) -> list[dict[str, Any]]:
    for col in (x, y):
        if col not in df.columns:
            raise DatasetError(f"Unknown column '{col}'.")
        if not pd.api.types.is_numeric_dtype(df[col]):
            raise DatasetError(f"Column '{col}' is not numeric.")
    data = df[[x, y]].dropna()
    if len(data) > SCATTER_POINTS:
        data = data.sample(SCATTER_POINTS, random_state=0)
    return [{"x": _num(a), "y": _num(b)} for a, b in data.itertuples(index=False)]


def group_summary(df: pd.DataFrame, by: str, value: str, agg: str) -> list[dict[str, Any]]:
    if by not in df.columns or value not in df.columns:
        raise DatasetError("Unknown column.")
    if agg not in {"mean", "sum", "count", "median", "min", "max"}:
        raise DatasetError("Unknown aggregation.")
    if agg != "count" and not pd.api.types.is_numeric_dtype(df[value]):
        raise DatasetError(f"Column '{value}' is not numeric.")
    keys = df[by]
    is_time = pd.api.types.is_datetime64_any_dtype(keys)
    if is_time:
        keys = keys.dt.to_period("M").astype(str)
    grouped = df.assign(_key=keys.astype(str)).groupby("_key")[value].agg(agg)
    if is_time:
        grouped = grouped.sort_index().tail(36)  # months in order
    else:
        grouped = grouped.sort_values(ascending=False).head(20)
    return [{"label": str(k), "value": _num(v)} for k, v in grouped.items()]
