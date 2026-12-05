"""BIN-wise revenue review for the Gazipur Circle-03 monthly workbook.

Reads one month sheet (by default "October-26 (Main File)"), keeps every
organization row, and writes the fixed review sentence for it:

** 2026-27 অর্থবছরে অক্টোবর/26 মাসে <this month's collection> টাকা এবং
2025-26 অর্থবছরের অক্টোবর/25 মাস <same month last year> টাকা বা (<growth %>%)।
গত অর্থবছরের তুলনায় অক্টোবর/26 মাস পর্যন্ত রাজস্ব <ধনাত্নক|ঋনাত্নক>
<difference> টাকা বা (<growth %>%)।

All amounts in the sheet are in thousand Taka.
"""

from __future__ import annotations

import io
import re
from dataclasses import dataclass, field
from pathlib import Path

import openpyxl

DEFAULT_SHEET = "October-26 (Main File)"

# Sheet columns (1-based letters from the workbook header, row 6-9).
COL = {
    "item_group": "B",
    "item": "D",
    "item_no": "E",
    "bin": "F",
    "name": "G",
    "range": "H",
    "target": "I",            # month target
    "collection": "J",        # month collection, this year
    "collection_ly": "K",     # same month, last year
    "diff_target": "L",
    "ratio_target": "M",
    "diff_ly": "N",           # month vs last year
    "ratio_ly": "O",
    "upto_target": "P",
    "upto_collection": "Q",
    "upto_collection_ly": "R",
    "upto_diff_target": "S",
    "upto_ratio_target": "T",
    "upto_diff_ly": "U",      # up to month vs last year
    "upto_ratio_ly": "V",
}
IDX = {k: openpyxl.utils.column_index_from_string(v) - 1 for k, v in COL.items()}

MONTHS_BN = {
    "jan": "জানুয়ারি", "feb": "ফেব্রুয়ারি", "mar": "মার্চ", "apr": "এপ্রিল",
    "may": "মে", "jun": "জুন", "jul": "জুলাই", "aug": "আগস্ট",
    "sep": "সেপ্টেম্বর", "oct": "অক্টোবর", "nov": "নভেম্বর", "dec": "ডিসেম্বর",
}
FY_START_MONTH = 7  # Bangladesh fiscal year starts in July
MONTH_NUM = {m: i for i, m in enumerate(MONTHS_BN, 1)}


class ReviewError(ValueError):
    pass


@dataclass
class Period:
    month_key: str    # "oct"
    year: int         # 26 (two digits, as in the sheet)

    @property
    def month_bn(self) -> str:
        return MONTHS_BN[self.month_key]

    def fiscal_year(self, year: int) -> str:
        start = 2000 + year if MONTH_NUM[self.month_key] >= FY_START_MONTH else 2000 + year - 1
        return f"{start}-{str(start + 1)[-2:]}"

    @property
    def label(self) -> str:
        return f"{self.month_bn}/{self.year}"

    @property
    def label_ly(self) -> str:
        return f"{self.month_bn}/{self.year - 1}"


@dataclass
class ReviewData:
    source: str
    sheet: str
    period: Period
    rows: list[dict] = field(default_factory=list)
    by_bin: dict[str, list[dict]] = field(default_factory=dict)


def _num(value) -> float:
    if isinstance(value, bool) or value is None:
        return 0.0
    if isinstance(value, (int, float)):
        return float(value)
    try:
        return float(str(value).replace(",", ""))
    except ValueError:
        return 0.0


def taka(thousands: float) -> str:
    """Amount in thousand Taka -> "4 কোটি 72 লক্ষ 15 হাজার" (zero parts left out)."""
    total = round(abs(thousands))  # whole thousands
    if total == 0:
        return "0"
    crore, rest = divmod(total, 10_000)       # 1 crore = 10,000 thousand
    lakh, hajar = divmod(rest, 100)           # 1 lakh = 100 thousand
    parts = []
    if crore:
        parts.append(f"{crore} কোটি")
    if lakh:
        parts.append(f"{lakh} লক্ষ")
    if hajar:
        parts.append(f"{hajar} হাজার")
    return " ".join(parts)


def percent(ratio: float) -> str:
    """Sheet ratio (-1 = -100%) -> "-100", "6.44"."""
    value = round(ratio * 100, 2)
    if value == 0:
        return "0"
    text = f"{value:.2f}".rstrip("0").rstrip(".")
    return text


def review_text(row: dict, period: Period) -> str:
    upto_diff = row["upto_diff_ly"]
    direction = "ঋনাত্নক" if upto_diff < 0 else "ধনাত্নক"
    return (
        f"** {period.fiscal_year(period.year)} অর্থবছরে {period.label} মাসে {taka(row['collection'])} টাকা এবং "
        f"{period.fiscal_year(period.year - 1)} অর্থবছরের {period.label_ly} মাস {taka(row['collection_ly'])} টাকা "
        f"বা ({percent(row['ratio_ly'])}%)। "
        f"গত অর্থবছরের তুলনায় {period.label} মাস পর্যন্ত রাজস্ব {direction} {taka(upto_diff)} টাকা "
        f"বা ({percent(row['upto_ratio_ly'])}%)।"
    )


def normalize_bin(value: str) -> str:
    return re.sub(r"[^0-9a-z]", "", str(value).lower())


def _period_from_header(header: str) -> Period:
    match = re.search(r"([A-Za-z]{3})[A-Za-z]*\s*/\s*(\d{2})", header or "")
    if not match or match.group(1).lower() not in MONTHS_BN:
        raise ReviewError(f"Could not read the month from the sheet header ({header!r}).")
    return Period(match.group(1).lower(), int(match.group(2)))


def load(source: str | Path | bytes, sheet: str = DEFAULT_SHEET, name: str | None = None) -> ReviewData:
    stream = io.BytesIO(source) if isinstance(source, (bytes, bytearray)) else source
    try:
        wb = openpyxl.load_workbook(stream, data_only=True, read_only=True)
    except Exception as exc:
        raise ReviewError(f"Could not open the Excel file: {exc}") from exc
    try:
        if sheet not in wb.sheetnames:
            raise ReviewError(f"The workbook has no sheet named '{sheet}'.")
        ws = wb[sheet]
        rows_iter = ws.iter_rows(min_row=1, max_col=23, values_only=True)
        header_rows = [next(rows_iter, ()) for _ in range(9)]
        period = _period_from_header(str(header_rows[5][IDX["collection"]] or ""))

        data = ReviewData(source=name or str(getattr(source, "name", source)), sheet=sheet, period=period)
        for excel_row, values in enumerate(rows_iter, start=10):
            values = list(values) + [None] * (23 - len(values))
            name_cell = values[IDX["name"]]
            if any(isinstance(v, str) and v.strip().lower().startswith("total") for v in values):
                if excel_row > 100 and any(isinstance(v, str) and "total vat" in v.lower() for v in values):
                    break  # summary block at the bottom of the sheet
                continue
            if not isinstance(name_cell, str) or not name_cell.strip() or name_cell.strip() == "0":
                continue
            bin_raw = values[IDX["bin"]]
            bin_text = str(bin_raw).strip() if bin_raw not in (None, 0, "0") else ""
            row = {
                "row": excel_row,
                "bin": bin_text,
                "name": name_cell.strip(),
                "item": str(values[IDX["item"]] or "").strip(),
                "item_group": str(values[IDX["item_group"]] or "").strip(),
                "range": str(values[IDX["range"]] or "").strip(),
            }
            for key in COL:
                if key not in row:
                    row[key] = _num(values[IDX[key]])
            row["review"] = review_text(row, period)
            data.rows.append(row)
            if bin_text:
                data.by_bin.setdefault(normalize_bin(bin_text), []).append(row)
    finally:
        wb.close()

    if not data.rows:
        raise ReviewError(f"No organization rows were found in '{sheet}'.")
    return data


def search(data: ReviewData, query: str, limit: int = 12) -> dict:
    """Exact BIN match returns its reviews; otherwise BINs/names that contain the query."""
    key = normalize_bin(query)
    if not key:
        return {"exact": False, "results": [], "suggestions": []}
    if key in data.by_bin:
        return {"exact": True, "results": data.by_bin[key], "suggestions": []}

    q_lower = query.strip().lower()
    suggestions = []
    for norm, rows in data.by_bin.items():
        first = rows[0]
        if key in norm or (len(q_lower) >= 3 and q_lower in first["name"].lower()):
            suggestions.append({
                "bin": first["bin"],
                "name": first["name"],
                "items": sorted({r["item"] for r in rows if r["item"]}),
                "starts": norm.startswith(key),
            })
    suggestions.sort(key=lambda s: (not s["starts"], s["bin"]))
    return {"exact": False, "results": [], "suggestions": suggestions[:limit]}
