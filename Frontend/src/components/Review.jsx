import { useEffect, useRef, useState } from "react";
import { api } from "../api.js";

// Amounts in the sheet are in thousand Taka.
function lakh(thousands) {
  const v = Math.round(Math.abs(thousands));
  const sign = thousands < 0 ? "-" : "";
  if (v === 0) return "0";
  if (v >= 10000) return `${sign}${(v / 10000).toLocaleString("en-IN", { maximumFractionDigits: 2 })} কোটি`;
  if (v >= 100) return `${sign}${(v / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })} লক্ষ`;
  return `${sign}${v.toLocaleString("en-IN")} হাজার`;
}

function pct(ratio) {
  const v = Math.round(ratio * 10000) / 100;
  return `${v > 0 ? "+" : ""}${v}%`;
}

export default function Review() {
  const [status, setStatus] = useState(null);
  const [query, setQuery] = useState("");
  const [result, setResult] = useState(null);
  const [suggestions, setSuggestions] = useState([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const input = useRef(null);
  const fileInput = useRef(null);

  useEffect(() => {
    api.reviewStatus().then(setStatus).catch((e) => setError(e.message));
  }, []);

  // Live suggestions while typing.
  useEffect(() => {
    if (!status?.loaded || query.trim().length < 3) {
      setSuggestions([]);
      return;
    }
    const t = setTimeout(() => {
      api.reviewSearch(query).then((r) => setSuggestions(r.exact ? [] : r.suggestions)).catch(() => {});
    }, 200);
    return () => clearTimeout(t);
  }, [query, status]);

  async function search(q = query) {
    const text = q.trim();
    if (!text) return;
    setBusy(true);
    setError("");
    setSuggestions([]);
    try {
      const r = await api.reviewSearch(text);
      setResult({ query: text, ...r });
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function upload(file) {
    if (!file) return;
    setUploading(true);
    setError("");
    try {
      setStatus(await api.reviewUpload(file));
      setTimeout(() => input.current?.focus(), 50);
    } catch (e) {
      setError(e.message);
    } finally {
      setUploading(false);
    }
  }

  return (
    <main className="review-page">
      <section className="review-hero">
        <p className="eyebrow">প্রতিষ্ঠানভিত্তিক রাজস্ব রিভিউ</p>
        <h1>BIN দিয়ে খুঁজুন, <span className="grad-text">রিভিউ পান</span></h1>
        <p className="lead">
          {status?.loaded
            ? <>Customs, Excise ও VAT, গাজীপুর সার্কেল-03 · <b>{status.period}</b> মাসের হিসাব</>
            : "রাজস্ব ওয়ার্কবুক (.xlsx) আপলোড করুন, তারপর যেকোনো প্রতিষ্ঠানের BIN নম্বর লিখে রিভিউ দেখুন।"}
        </p>

        {status?.loaded && (
          <form
            className="searchbar"
            onSubmit={(e) => {
              e.preventDefault();
              search();
            }}
          >
            <SearchIcon />
            <input
              ref={input}
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="BIN নম্বর লিখুন, যেমন 000274026-1201"
              aria-label="BIN নম্বর"
              inputMode="search"
            />
            <button className="btn primary" disabled={busy || !query.trim()}>
              {busy ? <><span className="spinner" aria-hidden="true" /> খোঁজা হচ্ছে</> : "খুঁজুন"}
            </button>
            {suggestions.length > 0 && (
              <ul className="suggest" role="listbox">
                {suggestions.map((s) => (
                  <li key={s.bin}>
                    <button
                      type="button"
                      onClick={() => {
                        setQuery(s.bin);
                        search(s.bin);
                      }}
                    >
                      <span className="mono">{s.bin}</span>
                      <span className="suggest-name">{s.name}</span>
                      <span className="suggest-items">{s.items.join(" · ")}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </form>
        )}

        {status && !status.loaded && (
          <div
            className={`dropzone${uploading ? " busy" : ""}`}
            role="button"
            tabIndex={0}
            onClick={() => !uploading && fileInput.current?.click()}
            onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && fileInput.current?.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              upload(e.dataTransfer.files?.[0]);
            }}
          >
            <input ref={fileInput} type="file" accept=".xlsx,.xlsm" hidden onChange={(e) => upload(e.target.files?.[0])} />
            <UploadIcon />
            <p className="drop-title">{uploading ? "ফাইল পড়া হচ্ছে…" : "এখানে Excel ফাইল টেনে আনুন বা ক্লিক করুন"}</p>
            <p className="drop-hint">“October-26 (Main File)” শিটটি থেকে তথ্য নেওয়া হবে</p>
          </div>
        )}

        {error && <div className="banner error" role="alert">{error}</div>}
      </section>

      {result && (
        <Results
          key={`${result.query}-${result.results.length}-${result.suggestions.length}`}
          result={result}
          onPick={(bin) => { setQuery(bin); search(bin); }}
        />
      )}

      {status?.loaded && (
        <p className="review-source">
          উৎস: {status.source} · {status.organizations.toLocaleString("en-IN")}টি এন্ট্রি · {status.bins.toLocaleString("en-IN")}টি BIN ·{" "}
          <button className="linkish" onClick={() => setStatus({ loaded: false })}>অন্য ফাইল আপলোড করুন</button>
        </p>
      )}
    </main>
  );
}

function Results({ result, onPick }) {
  if (result.exact) {
    const first = result.results[0];
    return (
      <section className="review-results">
        <header className="org-head">
          <div>
            <h2>{first.name}</h2>
            <p className="muted">
              BIN <span className="mono">{first.bin}</span> · রাজস্ব এলাকা {first.range || "—"} · {result.results.length}টি খাত
            </p>
          </div>
        </header>
        {result.results.map((row, i) => (
          <ReviewCard key={row.row} row={row} period={result.period} index={i} />
        ))}
      </section>
    );
  }
  if (result.suggestions.length) {
    return (
      <section className="review-results">
        <p className="muted">“{result.query}” নামে কোনো BIN হুবহু মেলেনি। এগুলোর একটি বেছে নিন:</p>
        <div className="pick-list">
          {result.suggestions.map((s) => (
            <button key={s.bin} className="pick card" onClick={() => onPick(s.bin)}>
              <span className="mono">{s.bin}</span>
              <b>{s.name}</b>
              <span className="muted small">{s.items.join(" · ")}</span>
            </button>
          ))}
        </div>
      </section>
    );
  }
  return (
    <section className="review-results">
      <div className="card empty"><p>“{result.query}” BIN-এর কোনো প্রতিষ্ঠান পাওয়া যায়নি। নম্বরটি আবার দেখুন।</p></div>
    </section>
  );
}

function ReviewCard({ row, period, index = 0 }) {
  const [copied, setCopied] = useState(false);
  const up = row.upto_diff_ly >= 0;

  async function copy() {
    try {
      await navigator.clipboard.writeText(row.review);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      /* clipboard blocked */
    }
  }

  const [month, yy] = period.split("/");
  const ly = `${month}/${Number(yy) - 1}`;

  return (
    <article className={`card review-card ${up ? "is-up" : "is-down"}`} style={{ "--i": index }}>
      <div className="card-head">
        <div>
          <span className="badge">{row.item || "—"}</span>
          {row.item_group && <span className="badge subtle">{row.item_group}</span>}
        </div>
        <span className={`trend ${up ? "up" : "down"}`}>
          <span aria-hidden="true">{up ? "▲" : "▼"}</span> {up ? "ধনাত্নক" : "ঋনাত্নক"} {pct(row.upto_ratio_ly)}
        </span>
      </div>

      <div className="review-box">
        <p className="review-text">{row.review}</p>
        <button className="btn secondary small-btn" onClick={copy}>{copied ? "কপি হয়েছে ✓" : "কপি করুন"}</button>
      </div>

      <div className="figures">
        <Figure label={`${period} লক্ষ্যমাত্রা`} value={lakh(row.target)} />
        <Figure label={`${period} আদায়`} value={lakh(row.collection)} strong />
        <Figure label={`${ly} আদায়`} value={lakh(row.collection_ly)} />
        <Figure label={`${period} পর্যন্ত লক্ষ্যমাত্রা`} value={lakh(row.upto_target)} />
        <Figure label={`${period} পর্যন্ত আদায়`} value={lakh(row.upto_collection)} strong />
        <Figure label={`${ly} পর্যন্ত আদায়`} value={lakh(row.upto_collection_ly)} />
      </div>
    </article>
  );
}

function Figure({ label, value, strong }) {
  return (
    <div className={`figure${strong ? " strong" : ""}`}>
      <span>{label}</span>
      <b>{value} টাকা</b>
    </div>
  );
}

function UploadIcon() {
  return (
    <svg className="drop-icon" width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
      <path d="M12 16V4m0 0l-4 4m4-4l4 4" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M4 15v3a2 2 0 002 2h12a2 2 0 002-2v-3" strokeLinecap="round" />
    </svg>
  );
}

function SearchIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <circle cx="11" cy="11" r="7" />
      <path d="M20 20l-3.5-3.5" strokeLinecap="round" />
    </svg>
  );
}
