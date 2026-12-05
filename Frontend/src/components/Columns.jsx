import { useState } from "react";
import { fmt } from "../api.js";
import { BarsChart, TimelineChart } from "./Charts.jsx";

const KIND_LABEL = { numeric: "Number", categorical: "Category", datetime: "Date", text: "Text" };

export default function Columns({ dataset }) {
  const [filter, setFilter] = useState("all");
  const kinds = ["all", ...new Set(dataset.columns.map((c) => c.kind))];
  const columns = dataset.columns.filter((c) => filter === "all" || c.kind === filter);

  return (
    <div className="stack">
      <div className="filters" role="group" aria-label="Filter columns by type">
        {kinds.map((k) => (
          <button key={k} className={filter === k ? "chip active" : "chip"} onClick={() => setFilter(k)}>
            {k === "all" ? `All (${dataset.columns.length})` : KIND_LABEL[k]}
          </button>
        ))}
      </div>
      <div className="column-grid">
        {columns.map((col) => (
          <ColumnCard key={col.name} col={col} rows={dataset.summary.rows} />
        ))}
      </div>
    </div>
  );
}

function ColumnCard({ col, rows }) {
  const st = col.stats;
  const isId = col.kind !== "numeric" && col.kind !== "datetime" && col.unique === rows && rows > 20;
  let facts = [];
  if (col.kind === "numeric") {
    facts = [
      ["Mean", st.mean], ["Median", st.median], ["Min", st.min], ["Max", st.max], ["Std dev", st.std],
    ];
  } else if (col.kind === "datetime") {
    facts = [["From", st.min?.slice(0, 10)], ["To", st.max?.slice(0, 10)]];
  } else {
    facts = [["Most common", st.top], ["Its count", st.top_count]];
  }

  return (
    <article className="card column-card">
      <div className="card-head">
        <h3 title={col.name}>{col.name}</h3>
        <span className={`badge kind-${col.kind}`}>{KIND_LABEL[col.kind]}</span>
      </div>
      <dl className="facts">
        <div><dt>Unique</dt><dd>{fmt(col.unique)}</dd></div>
        <div>
          <dt>Missing</dt>
          <dd className={col.missing_pct >= 5 ? "warn-text" : undefined}>
            {fmt(col.missing)} <span className="muted">({col.missing_pct}%)</span>
          </dd>
        </div>
        {facts.map(([k, v]) => (
          <div key={k}><dt>{k}</dt><dd title={String(v ?? "")}>{fmt(v)}</dd></div>
        ))}
      </dl>
      <div className="mini-chart">
        <p className="chart-caption">
          {isId ? "Values" : col.kind === "numeric" ? "Distribution" : col.kind === "datetime" ? "Rows over time" : "Top values"}
        </p>
        {isId ? (
          <p className="muted small">Every value is different, so this looks like an ID. Nothing to chart.</p>
        ) : col.kind === "datetime" ? (
          <TimelineChart data={col.chart.data} height={170} />
        ) : col.kind === "numeric" ? (
          <BarsChart data={col.chart.data} height={170} />
        ) : (
          <BarsChart data={col.chart.data.slice(0, 6)} height={170} horizontal />
        )}
      </div>
    </article>
  );
}
