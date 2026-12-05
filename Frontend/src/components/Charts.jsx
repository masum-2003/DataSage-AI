// Shared chart pieces. Colors come from CSS custom properties (styles.css),
// so light and dark mode swap in one place.
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { compact, fmt } from "../api.js";

const axis = { stroke: "var(--axis)", tick: { fill: "var(--text-secondary)", fontSize: 12 }, tickLine: false };
const grid = <CartesianGrid stroke="var(--grid)" vertical={false} />;

function ChartTooltip({ active, payload, label, valueLabel }) {
  if (!active || !payload?.length) return null;
  const p = payload[0];
  return (
    <div className="chart-tooltip">
      <div className="tt-label">{label ?? p.payload.label}</div>
      <div className="tt-value">
        <span className="tt-swatch" />
        {valueLabel}: <b>{fmt(p.value)}</b>
      </div>
    </div>
  );
}

export function BarsChart({ data, valueKey = "count", valueLabel = "Rows", height = 260, horizontal = false }) {
  if (!data?.length) return <p className="muted">No values to chart.</p>;
  if (horizontal) {
    const longest = Math.max(...data.map((d) => String(d.label).length));
    return (
      <ResponsiveContainer width="100%" height={Math.max(height, data.length * 30 + 40)}>
        <BarChart data={data} layout="vertical" margin={{ left: 8, right: 24, top: 4, bottom: 4 }} barCategoryGap={2}>
          <CartesianGrid stroke="var(--grid)" horizontal={false} />
          <XAxis type="number" {...axis} tickFormatter={compact} />
          <YAxis type="category" dataKey="label" {...axis} width={Math.min(160, longest * 7 + 12)} interval={0} />
          <Tooltip cursor={{ fill: "var(--hover)" }} content={<ChartTooltip valueLabel={valueLabel} />} />
          <Bar dataKey={valueKey} fill="var(--series-1)" radius={[0, 4, 4, 0]} maxBarSize={22} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    );
  }
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={{ left: 0, right: 8, top: 8, bottom: 4 }} barCategoryGap={2}>
        {grid}
        <XAxis dataKey="label" {...axis} interval="preserveStartEnd" minTickGap={12} />
        <YAxis {...axis} tickFormatter={compact} width={48} />
        <Tooltip cursor={{ fill: "var(--hover)" }} content={<ChartTooltip valueLabel={valueLabel} />} />
        <Bar dataKey={valueKey} fill="var(--series-1)" radius={[4, 4, 0, 0]} isAnimationActive={false} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function TimelineChart({ data, height = 260, valueLabel = "Rows" }) {
  if (!data?.length) return <p className="muted">No dates to chart.</p>;
  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={data} margin={{ left: 0, right: 12, top: 8, bottom: 4 }}>
        {grid}
        <XAxis dataKey="label" {...axis} minTickGap={16} />
        <YAxis {...axis} tickFormatter={compact} width={48} />
        <Tooltip cursor={{ stroke: "var(--axis)" }} content={<ChartTooltip valueLabel={valueLabel} />} />
        <Line type="monotone" dataKey="count" stroke="var(--series-1)" strokeWidth={2} dot={false} activeDot={{ r: 5 }} isAnimationActive={false} />
      </LineChart>
    </ResponsiveContainer>
  );
}

function ScatterTip({ active, payload, x, y }) {
  if (!active || !payload?.length) return null;
  const d = payload[0].payload;
  return (
    <div className="chart-tooltip">
      <div>{x}: <b>{fmt(d.x)}</b></div>
      <div>{y}: <b>{fmt(d.y)}</b></div>
    </div>
  );
}

export function ScatterPlot({ points, x, y, height = 340 }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <ScatterChart margin={{ left: 8, right: 16, top: 8, bottom: 24 }}>
        <CartesianGrid stroke="var(--grid)" />
        <XAxis type="number" dataKey="x" name={x} {...axis} tickFormatter={compact}
          label={{ value: x, position: "insideBottom", offset: -14, fill: "var(--text-secondary)", fontSize: 12 }} />
        <YAxis type="number" dataKey="y" name={y} {...axis} tickFormatter={compact} width={56}
          label={{ value: y, angle: -90, position: "insideLeft", fill: "var(--text-secondary)", fontSize: 12 }} />
        <Tooltip cursor={{ strokeDasharray: "3 3" }} content={<ScatterTip x={x} y={y} />} />
        <Scatter data={points} fill="var(--series-1)" fillOpacity={0.55} stroke="var(--surface-1)" strokeWidth={1} isAnimationActive={false} />
      </ScatterChart>
    </ResponsiveContainer>
  );
}

// Diverging blue (positive) ↔ red (negative) with a neutral gray midpoint.
export function corrColor(r) {
  if (r === null || r === undefined) return "var(--neutral)";
  const t = Math.min(1, Math.abs(r));
  const pole = r >= 0 ? "var(--div-pos)" : "var(--div-neg)";
  return `color-mix(in oklab, ${pole} ${Math.round(t * 100)}%, var(--neutral))`;
}
