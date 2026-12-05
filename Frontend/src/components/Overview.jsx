import { useState } from "react";
import Markdown from "react-markdown";
import { api, fmt } from "../api.js";

const LEVELS = {
  warning: { icon: "!", label: "Check" },
  info: { icon: "i", label: "Note" },
  success: { icon: "✓", label: "Finding" },
};

export default function Overview({ dataset, report, setReport, onAsk }) {
  const s = dataset.summary;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function generate() {
    setBusy(true);
    setError("");
    try {
      setReport((await api.insights(dataset.id)).report);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  const types = [
    ["numeric", s.numeric_columns],
    ["categorical", s.categorical_columns],
    ["date", s.datetime_columns],
    ["text", s.text_columns],
  ].filter(([, n]) => n > 0);

  return (
    <div className="stack">
      <section className="tiles">
        <Tile label="Rows" value={fmt(s.rows)} />
        <Tile label="Columns" value={fmt(s.columns)} note={types.map(([t, n]) => `${n} ${t}`).join(" · ")} />
        <Tile label="Missing cells" value={`${s.missing_pct}%`} note={`${fmt(s.missing_cells)} empty cells`} />
        <Tile label="Duplicate rows" value={fmt(s.duplicate_rows)} note={`${s.memory_kb.toLocaleString()} KB in memory`} />
      </section>

      <div className="grid-2">
        <section className="card">
          <h2>Quick findings</h2>
          <p className="muted">Checked automatically with statistics, no AI involved.</p>
          <ul className="insights">
            {dataset.insights.map((item, i) => {
              const level = LEVELS[item.level] ?? LEVELS.info;
              return (
                <li key={i} className={`insight ${item.level}`}>
                  <span className="insight-icon" aria-hidden="true">{level.icon}</span>
                  <div>
                    <span className="insight-tag">{level.label}</span>
                    <strong>{item.title}</strong>
                    <p>{item.detail}</p>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>

        <section className="card ai-card">
          <div className="card-head">
            <h2>AI report</h2>
            <span className="badge ai">Claude</span>
          </div>
          {report ? (
            <div className="markdown">
              <Markdown>{report}</Markdown>
            </div>
          ) : (
            <div className="empty">
              <p>Get a written summary of what this data shows, what to watch out for, and what to analyze next.</p>
              <button className="btn primary" onClick={generate} disabled={busy}>
                {busy ? "Writing report…" : "Generate AI report"}
              </button>
              {busy && <p className="muted small">This can take up to a minute.</p>}
            </div>
          )}
          {error && <div className="banner error" role="alert">{error}</div>}
          {report && (
            <button className="btn ghost" onClick={onAsk}>Ask a follow-up question →</button>
          )}
        </section>
      </div>
    </div>
  );
}

function Tile({ label, value, note }) {
  return (
    <div className="tile card">
      <span className="tile-label">{label}</span>
      <span className="tile-value">{value}</span>
      {note && <span className="tile-note">{note}</span>}
    </div>
  );
}
