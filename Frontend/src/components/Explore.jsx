import { useEffect, useMemo, useState } from "react";
import { api } from "../api.js";
import { BarsChart, ScatterPlot, corrColor } from "./Charts.jsx";

const AGGS = [
  ["sum", "Total"],
  ["mean", "Average"],
  ["median", "Median"],
  ["count", "Count"],
  ["min", "Minimum"],
  ["max", "Maximum"],
];

export default function Explore({ dataset }) {
  const numeric = useMemo(() => dataset.columns.filter((c) => c.kind === "numeric").map((c) => c.name), [dataset]);
  // Categories first, then dates, so the default chart compares groups.
  const groupable = useMemo(
    () => [
      ...dataset.columns.filter((c) => c.kind === "categorical" && c.unique <= 50),
      ...dataset.columns.filter((c) => c.kind === "datetime"),
    ].map((c) => c.name),
    [dataset]
  );

  return (
    <div className="stack">
      {groupable.length > 0 && numeric.length > 0 && <GroupChart dataset={dataset} groupable={groupable} numeric={numeric} />}
      {numeric.length >= 2 && <ScatterCard dataset={dataset} numeric={numeric} />}
      {dataset.correlations.matrix.length > 0 && <Heatmap corr={dataset.correlations} />}
      {numeric.length < 2 && groupable.length === 0 && (
        <div className="card empty"><p>This dataset needs number or category columns to explore with charts.</p></div>
      )}
    </div>
  );
}

export function pickMeasure(numeric) {
  for (const pattern of [/revenue|sales|income/i, /amount|total|profit/i, /price|cost|spend/i]) {
    const hit = numeric.find((n) => pattern.test(n));
    if (hit) return hit;
  }
  return numeric[0];
}

function Select({ label, value, onChange, options }) {
  return (
    <label className="select">
      <span>{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map((o) => {
          const [v, text] = Array.isArray(o) ? o : [o, o];
          return <option key={v} value={v}>{text}</option>;
        })}
      </select>
    </label>
  );
}

function useApi(fn, deps) {
  const [state, setState] = useState({ data: null, error: "", loading: true });
  useEffect(() => {
    let live = true;
    setState((s) => ({ ...s, loading: true, error: "" }));
    fn()
      .then((data) => live && setState({ data, error: "", loading: false }))
      .catch((e) => live && setState({ data: null, error: e.message, loading: false }));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return state;
}

function GroupChart({ dataset, groupable, numeric }) {
  const [by, setBy] = useState(groupable[0]);
  const [value, setValue] = useState(pickMeasure(numeric));
  const [agg, setAgg] = useState("sum");
  const { data, error, loading } = useApi(() => api.group(dataset.id, by, value, agg), [dataset.id, by, value, agg]);
  const aggLabel = AGGS.find(([a]) => a === agg)[1];
  const isTime = dataset.columns.find((c) => c.name === by)?.kind === "datetime";

  return (
    <section className="card">
      <div className="card-head wrap">
        <div>
          <h2>Compare groups</h2>
          <p className="muted">
            {aggLabel} of <b>{value}</b> {isTime ? <>per month of <b>{by}</b></> : <>for each <b>{by}</b> (top 20)</>}
          </p>
        </div>
        <div className="filters">
          <Select label="Group by" value={by} onChange={setBy} options={groupable} />
          <Select label="Measure" value={value} onChange={setValue} options={numeric} />
          <Select label="Calculation" value={agg} onChange={setAgg} options={AGGS} />
        </div>
      </div>
      {error ? <div className="banner error">{error}</div> : (
        <div className={loading ? "loading" : undefined}>
          <BarsChart data={data?.data ?? []} valueKey="value" valueLabel={`${aggLabel} of ${value}`} horizontal={!isTime} height={280} />
        </div>
      )}
    </section>
  );
}

function ScatterCard({ dataset, numeric }) {
  const top = dataset.correlations.top_pairs[0];
  const [x, setX] = useState(top?.a ?? numeric[0]);
  const [y, setY] = useState(top?.b ?? numeric[1]);
  const { data, error, loading } = useApi(() => api.scatter(dataset.id, x, y), [dataset.id, x, y]);
  const pair = dataset.correlations.top_pairs.find((p) => (p.a === x && p.b === y) || (p.a === y && p.b === x));

  return (
    <section className="card">
      <div className="card-head wrap">
        <div>
          <h2>Relationship between two numbers</h2>
          <p className="muted">
            Each dot is one row{data?.points?.length >= 800 ? " (random sample of 800)" : ""}.
            {pair && <> Correlation <b>r = {pair.r.toFixed(2)}</b>.</>}
          </p>
        </div>
        <div className="filters">
          <Select label="Horizontal" value={x} onChange={setX} options={numeric} />
          <Select label="Vertical" value={y} onChange={setY} options={numeric} />
        </div>
      </div>
      {error ? <div className="banner error">{error}</div> : (
        <div className={loading ? "loading" : undefined}>
          <ScatterPlot points={data?.points ?? []} x={x} y={y} />
        </div>
      )}
    </section>
  );
}

function Heatmap({ corr }) {
  const [hover, setHover] = useState(null);
  const n = corr.columns.length;
  return (
    <section className="card">
      <div className="card-head wrap">
        <div>
          <h2>Correlation map</h2>
          <p className="muted">How strongly each pair of number columns moves together, from −1 to +1.</p>
        </div>
        <div className="legend-scale" aria-hidden="true">
          <span>−1</span><i className="scale-bar" /><span>+1</span>
        </div>
      </div>
      <p className="hover-readout" aria-live="polite">
        {hover ? <><b>{hover.a}</b> × <b>{hover.b}</b>: r = {hover.r?.toFixed(2) ?? "—"}</> : "Hover a cell to read it."}
      </p>
      <div className="heatmap-scroll">
        <table className="heatmap" style={{ "--n": n }}>
          <thead>
            <tr>
              <th />
              {corr.columns.map((c) => <th key={c} scope="col"><span>{c}</span></th>)}
            </tr>
          </thead>
          <tbody>
            {corr.matrix.map((row, i) => (
              <tr key={corr.columns[i]}>
                <th scope="row">{corr.columns[i]}</th>
                {row.map((r, j) => (
                  <td
                    key={j}
                    style={{ background: corrColor(r), color: Math.abs(r ?? 0) > 0.55 ? "#fff" : "var(--text-primary)" }}
                    onMouseEnter={() => setHover({ a: corr.columns[i], b: corr.columns[j], r })}
                    onMouseLeave={() => setHover(null)}
                    title={`${corr.columns[i]} × ${corr.columns[j]}: ${r?.toFixed(2)}`}
                  >
                    {r === null ? "—" : r.toFixed(2)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
