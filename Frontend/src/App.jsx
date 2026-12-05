import { useEffect, useState } from "react";
import { api } from "./api.js";
import Landing from "./components/Landing.jsx";
import Overview from "./components/Overview.jsx";
import Columns from "./components/Columns.jsx";
import Explore from "./components/Explore.jsx";
import DataTable from "./components/DataTable.jsx";
import AskAI from "./components/AskAI.jsx";
import Review from "./components/Review.jsx";

const TABS = [
  { id: "overview", label: "Overview" },
  { id: "columns", label: "Columns" },
  { id: "explore", label: "Explore" },
  { id: "data", label: "Data" },
  { id: "ask", label: "Ask AI" },
];

export default function App() {
  const [mode, setMode] = useState(() => (window.location.hash === "#analysis" ? "analysis" : "review"));
  const [dataset, setDataset] = useState(null);
  const [tab, setTab] = useState("overview");
  const [health, setHealth] = useState(null);
  // AI state is kept here so it survives switching tabs.
  const [report, setReport] = useState(null);
  const [chat, setChat] = useState([]);

  useEffect(() => {
    api.health().then(setHealth).catch(() => setHealth({ status: "down" }));
  }, []);

  function switchMode(next) {
    setMode(next);
    window.location.hash = next;
  }

  function open(ds) {
    setDataset(ds);
    setTab("overview");
    setReport(null);
    setChat([]);
    window.scrollTo(0, 0);
  }

  return (
    <div className="app">
      <div className="bg-orbs" aria-hidden="true"><i /><i /><i /></div>
      <header className="topbar">
        <button className="brand" onClick={() => setDataset(null)} aria-label="DataSage AI home">
          <Logo />
          <span>DataSage<b> AI</b></span>
        </button>
        <nav className="modes" aria-label="Sections">
          <button className={mode === "review" ? "mode active" : "mode"} onClick={() => switchMode("review")}>BIN রিভিউ</button>
          <button className={mode === "analysis" ? "mode active" : "mode"} onClick={() => switchMode("analysis")}>ডেটা বিশ্লেষণ</button>
        </nav>
        {mode === "analysis" && dataset && (
          <div className="topbar-file">
            <span className="file-name" title={dataset.name}>{dataset.name}</span>
            <button className="btn ghost small" onClick={() => setDataset(null)}>New dataset</button>
          </div>
        )}
      </header>

      {health?.status === "down" && (
        <div className="banner error">Cannot reach the DataSage server. Start the backend with <code>python start.py</code>.</div>
      )}

      {mode === "review" ? (
        <Review />
      ) : !dataset ? (
        <Landing onLoaded={open} />
      ) : (
        <main className="dashboard">
          <nav className="tabs" role="tablist">
            {TABS.map((t) => (
              <button
                key={t.id}
                role="tab"
                aria-selected={tab === t.id}
                className={tab === t.id ? "tab active" : "tab"}
                onClick={() => setTab(t.id)}
              >
                {t.label}
              </button>
            ))}
          </nav>
          {tab === "overview" && (
            <Overview dataset={dataset} report={report} setReport={setReport} onAsk={() => setTab("ask")} />
          )}
          {tab === "columns" && <Columns dataset={dataset} />}
          {tab === "explore" && <Explore dataset={dataset} />}
          {tab === "data" && <DataTable dataset={dataset} />}
          {tab === "ask" && <AskAI dataset={dataset} chat={chat} setChat={setChat} health={health} />}
        </main>
      )}

      <footer className="footer">
        DataSage AI · আপলোড করা ফাইল শুধু এই সার্ভারের মেমোরিতে থাকে, সার্ভার বন্ধ হলে মুছে যায়।
      </footer>
    </div>
  );
}

function Logo() {
  return (
    <svg width="28" height="28" viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="8" fill="var(--series-1)" />
      <rect x="7" y="16" width="4" height="9" rx="1" fill="#fff" />
      <rect x="14" y="10" width="4" height="15" rx="1" fill="#fff" />
      <rect x="21" y="6" width="4" height="19" rx="1" fill="#fff" />
    </svg>
  );
}
