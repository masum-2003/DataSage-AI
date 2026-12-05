import { useRef, useState } from "react";
import { api } from "../api.js";

const FEATURES = [
  {
    title: "Instant profile",
    text: "Row counts, missing values, duplicates and statistics for every column, the moment your file lands.",
  },
  {
    title: "Charts that explain",
    text: "Distributions, group comparisons, scatter plots and a correlation map, without writing a formula.",
  },
  {
    title: "Ask in plain words",
    text: "Ask “Which region earns the most?” and get an answer with the numbers behind it, written by Claude.",
  },
];

export default function Landing({ onLoaded }) {
  const input = useRef(null);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function run(task) {
    setBusy(true);
    setError("");
    try {
      onLoaded(await task());
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  function handleFiles(files) {
    const file = files?.[0];
    if (file) run(() => api.upload(file));
  }

  return (
    <main className="landing">
      <section className="hero">
        <p className="eyebrow">AI data analysis</p>
        <h1>Understand your data <span className="grad-text">in seconds.</span></h1>
        <p className="lead">
          Drop in a CSV or Excel file. DataSage profiles it, charts it, flags what looks wrong,
          and answers your questions about it.
        </p>

        <div
          className={`dropzone${dragging ? " dragging" : ""}${busy ? " busy" : ""}`}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            handleFiles(e.dataTransfer.files);
          }}
          onClick={() => !busy && input.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && input.current?.click()}
        >
          <input
            ref={input}
            type="file"
            accept=".csv,.tsv,.txt,.xlsx,.xls,.json"
            hidden
            onChange={(e) => handleFiles(e.target.files)}
          />
          <UploadIcon />
          {busy ? (
            <p className="drop-title">Analyzing your data…</p>
          ) : (
            <>
              <p className="drop-title">Drag a file here, or click to choose</p>
              <p className="drop-hint">CSV, TSV, Excel or JSON · up to 25 MB</p>
            </>
          )}
        </div>

        <div className="hero-actions">
          <span>No file handy?</span>
          <button className="btn secondary" disabled={busy} onClick={() => run(api.sample)}>
            Try the sample sales data
          </button>
        </div>
        {error && <div className="banner error" role="alert">{error}</div>}
      </section>

      <section className="features">
        {FEATURES.map((f, i) => (
          <article key={f.title} className="feature card">
            <span className="feature-num">0{i + 1}</span>
            <h3>{f.title}</h3>
            <p>{f.text}</p>
          </article>
        ))}
      </section>
    </main>
  );
}

function UploadIcon() {
  return (
    <svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
      <path d="M12 16V4m0 0l-4 4m4-4l4 4" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M4 15v3a2 2 0 002 2h12a2 2 0 002-2v-3" strokeLinecap="round" />
    </svg>
  );
}
