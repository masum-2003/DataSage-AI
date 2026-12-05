import { fmt } from "../api.js";

export default function DataTable({ dataset }) {
  const { columns, rows } = dataset.preview;
  const kinds = Object.fromEntries(dataset.columns.map((c) => [c.name, c.kind]));
  return (
    <section className="card">
      <div className="card-head">
        <h2>Data preview</h2>
        <span className="muted">First {rows.length} of {fmt(dataset.summary.rows)} rows</span>
      </div>
      <div className="table-scroll">
        <table className="data-table">
          <thead>
            <tr>
              <th className="row-num">#</th>
              {columns.map((c) => <th key={c}>{c}</th>)}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={i}>
                <td className="row-num">{i + 1}</td>
                {row.map((v, j) => {
                  const kind = kinds[columns[j]];
                  const text = v === null ? "" : kind === "datetime" ? String(v).slice(0, 10) : kind === "numeric" ? fmt(v) : String(v);
                  return (
                    <td key={j} className={`${kind === "numeric" ? "num" : ""}${v === null ? " null" : ""}`}>
                      {v === null ? "empty" : text}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
