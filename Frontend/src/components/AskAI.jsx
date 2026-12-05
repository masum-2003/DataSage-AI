import { useEffect, useRef, useState } from "react";
import Markdown from "react-markdown";
import { api } from "../api.js";
import { pickMeasure } from "./Explore.jsx";

function suggestions(dataset) {
  const num = dataset.columns.filter((c) => c.kind === "numeric").map((c) => c.name);
  const cat = dataset.columns.filter((c) => c.kind === "categorical" && c.unique <= 50).map((c) => c.name);
  const date = dataset.columns.find((c) => c.kind === "datetime")?.name;
  const measure = pickMeasure(num);
  const list = ["Summarize this dataset in 3 sentences."];
  if (cat[0] && measure) list.push(`Which ${cat[0]} has the highest total ${measure}?`);
  if (date && num[0]) list.push(`How does the data change over time by ${date}?`);
  list.push("What data quality problems should I fix first?");
  return list.slice(0, 4);
}

export default function AskAI({ dataset, chat, setChat, health }) {
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const end = useRef(null);

  useEffect(() => {
    end.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [chat, busy]);

  async function send(text) {
    const q = text.trim();
    if (!q || busy) return;
    setQuestion("");
    setError("");
    setBusy(true);
    const history = chat;
    setChat([...history, { role: "user", content: q }]);
    try {
      const { answer } = await api.ask(dataset.id, q, history);
      setChat([...history, { role: "user", content: q }, { role: "assistant", content: answer }]);
    } catch (e) {
      setChat(history);
      setQuestion(q);
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card chat">
      <div className="card-head">
        <div>
          <h2>Ask about your data</h2>
          <p className="muted">Claude reads the column statistics and the rows of <b>{dataset.name}</b> to answer.</p>
        </div>
        <span className="badge ai">Claude</span>
      </div>

      {health && health.ai_key_configured === false && (
        <div className="banner warn">
          The server has no <code>ANTHROPIC_API_KEY</code> set, so AI answers may not work. See the README to add one.
        </div>
      )}

      <div className="messages">
        {chat.length === 0 && (
          <div className="suggestions">
            <p className="muted">Try one of these:</p>
            {suggestions(dataset).map((s) => (
              <button key={s} className="chip" onClick={() => send(s)} disabled={busy}>{s}</button>
            ))}
          </div>
        )}
        {chat.map((m, i) => (
          <div key={i} className={`msg ${m.role}`}>
            {m.role === "assistant" ? <div className="markdown"><Markdown>{m.content}</Markdown></div> : m.content}
          </div>
        ))}
        {busy && <div className="msg assistant thinking"><span /><span /><span /></div>}
        <div ref={end} />
      </div>

      {error && <div className="banner error" role="alert">{error}</div>}

      <form
        className="composer"
        onSubmit={(e) => {
          e.preventDefault();
          send(question);
        }}
      >
        <textarea
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              send(question);
            }
          }}
          placeholder="Ask a question about the data…"
          rows={2}
          maxLength={2000}
          aria-label="Your question"
        />
        <button className="btn primary" disabled={busy || !question.trim()}>Ask</button>
      </form>
    </section>
  );
}
