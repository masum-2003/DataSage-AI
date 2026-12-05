# DataSage AI

Upload a spreadsheet and understand it in seconds. DataSage AI profiles your data,
charts it, flags problems, and answers questions about it in plain language using Claude.

## Features

- **Upload** CSV, TSV, Excel (`.xlsx`/`.xls`) or JSON files up to 25 MB, or try the built-in sample sales data.
- **Overview**: rows, columns, missing cells and duplicates, plus automatic findings such as outliers, skewed columns, ID-like columns and strong correlations.
- **Columns**: a card for every column with its statistics and a distribution chart.
- **Explore**: compare groups (total, average, median…), a scatter plot of any two number columns, and a correlation map.
- **Data**: a preview of the first 50 rows.
- **AI report and Ask AI**: Claude writes a summary report and answers follow-up questions about your data.

## BIN review (Gazipur Circle-03 revenue workbook)

The **BIN রিভিউ** page (the default page) reads the `October-26 (Main File)` sheet of the
Customs, Excise and VAT, Gazipur Circle-03 revenue workbook. Type a BIN and every entry of
that organization is shown with its review, written in this fixed format:

> ** 2026-27 অর্থবছরে অক্টোবর/26 মাসে {this month's collection} টাকা এবং 2025-26 অর্থবছরের অক্টোবর/25 মাস {same month last year} টাকা বা ({month growth}%)। গত অর্থবছরের তুলনায় অক্টোবর/26 মাস পর্যন্ত রাজস্ব {ধনাত্নক/ঋনাত্নক} {difference up to the month} টাকা বা ({growth up to the month}%)।

- Values come from columns J, K, O, U and V of the sheet (amounts in thousand Taka),
  written as "X কোটি Y লক্ষ Z হাজার" with zero parts left out.
- "ধনাত্নক" when collection up to the month is higher than last year, "ঋনাত্নক" when lower.
- Partial BINs and organization names show suggestions.

Load the workbook either by uploading it on the page, or by placing the `.xlsx` in
`Backend/data/` (or setting `DATASAGE_REVIEW_FILE=/path/to/file.xlsx`) before starting the
server. The workbook holds taxpayer data, so `Backend/data/` and `*.xlsx` are git-ignored:
never commit it.

## Project structure

```
Backend/            FastAPI server (Python)
  start.py          starts the server
  app/main.py       API routes, also serves the built website
  app/analysis.py   pandas profiling, charts data, rule-based findings
  app/ai.py         Claude integration (report + questions)
  app/review.py     BIN review: reads the revenue workbook, writes the review text
  app/sample_data/  sample sales dataset
Frontend/           React website (Vite + Recharts)
```

## Run it

You need Python 3.10+ and Node.js 18+.

### 1. Backend

```bash
cd Backend
python -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -r requirements.txt
python start.py
```

The API runs at http://127.0.0.1:8000.

### 2. Frontend (development)

In a second terminal:

```bash
cd Frontend
npm install
npm run dev
```

Open http://localhost:5173.

### One server for everything

Build the website once, and the backend serves it too:

```bash
cd Frontend && npm run build
cd ../Backend && python start.py
```

Then open http://127.0.0.1:8000.

## Turn on the AI features

The AI report and Ask AI need an Anthropic API key. Get one from the
[Claude Console](https://platform.claude.com/), then set it before starting the backend:

```bash
export ANTHROPIC_API_KEY=your-key-here     # Windows PowerShell: $env:ANTHROPIC_API_KEY="your-key-here"
```

Everything else works without a key.

Optional settings:

| Variable | Default | Meaning |
|---|---|---|
| `DATASAGE_MODEL` | `claude-opus-5-5` | Claude model to use |
| `DATASAGE_CORS_ORIGINS` | `http://localhost:5173` | Allowed website origins (comma separated) |
| `HOST` / `PORT` | `127.0.0.1` / `8000` | Server address |
| `RELOAD` | `1` | Auto-reload on code changes; set `0` in production |

## Notes

- Uploaded data is kept in the server's memory only (up to 20 datasets) and is cleared when the server restarts.
- For small files Claude receives the whole table; for large files it receives the column statistics and a random sample of 300 rows, and says when an answer is an estimate.
