"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type User = { id: string; email: string; name: string; picture: string | null; org: string; role: string; status: string };
type Src = { name: string; url?: string | null; observedAt: string };
type Band = { low: number; typical: number; high: number; unit: string; basis: string; confidence: string; sources: Src[]; ceiling?: number | null };
type JLine = { line: { description: string; category: string; brand?: string | null; quantity?: number | null; unit?: string | null; amount: number }; basisQty: number | null; band: Band | null; fairLow: number | null; fairTypical: number | null; fairHigh: number | null; status: string; overBy: number | null; note: string };
type Verdict = {
  label: string; headline: string; piTotalExGst: number; fairTotalExGst: number; fairRangeExGst: [number, number];
  differenceExGst: number; differencePct: number; confidence: string; judgedShare: number;
  marginCheck: null | { piGrandTotal: number; loanAmount: number; loanAssumed: boolean; fairCostInclGst: number; bankShareOfRealCost: number; customerStakeClaimed: number; customerStakeReal: number; subsidy: number | null };
  lines: JLine[]; flags: { code: string; severity: string; message: string }[];
  basis?: "lines" | "system"; itemised?: boolean; spec?: Spec; specSource?: Partial<Record<keyof Spec, "pi" | "user" | "derived">>;
  missing?: { key: string; label: string; why: string; required: boolean }[];
  system?: SysCheck | null;
};
type Spec = { systemKw: number | null; customerType: string | null; state: string | null; panelMake: string | null; panelWp: number | null; panelCount: number | null; panelDcr: boolean | null; panelTech: string | null; inverterMake: string | null; inverterType: string | null; inverterKw: number | null; structureType: string | null; batteryKwh: number | null };
type Part = { part: string; label: string; perKw: [number, number, number]; fair: [number, number, number]; piAmount: number | null; status: string; basis: string; assumed: string[]; sources: Src[] };
type SysCheck = { kw: number; piPerKw: number; fairPerKw: [number, number, number]; fairTotal: [number, number, number]; parts: Part[]; status: string; assumed: string[]; peers: { count: number; medianPerKw: number; segment: string } | null };
type Split = Partial<Record<"panels" | "inverter" | "structure" | "bos" | "installation" | "battery", number>>;
type Check = { id: string; header: Record<string, unknown>; readNotes: string[]; verdict: Verdict; createdAt: string; fileName?: string; sample?: boolean; prefilled?: boolean; sampleKind?: string; file?: string; split?: Split; audit?: { appVersion: string; sourcesUsed: Src[] } | null; expiresAt?: string | null; installerHistory?: { checks: number; avgDifferencePct: number; inflated: number } | null };
type HistRow = { id: string; fileName: string; createdAt: string; header?: { epcName?: string; systemKw?: number; state?: string }; verdict?: { label: string; headline: string } };
type View = "check" | "history" | "prices" | "admin";

const inr = (n: number | null | undefined) => (n == null ? "–" : (n < 0 ? "−₹" : "₹") + Math.abs(Math.round(n)).toLocaleString("en-IN"));
const lakh = (n: number) => (Math.abs(n) >= 100000 ? `${n < 0 ? "−" : ""}₹${(Math.abs(n) / 100000).toFixed(2)} L` : inr(n));
const rate = (n: number) => (n < 100 ? "₹" + n.toFixed(1) : inr(n));
const unitLabel: Record<string, string> = { per_wp: "/Wp", per_unit: " each", per_m: "/m", per_kg: "/kg", per_kw: "/kW" };
const statusLabel: Record<string, string> = { fair: "Fair", high: "High", low: "Low", cant_judge: "Can't judge" };
const labelText: Record<string, string> = { inflated: "Inflated", fair: "Fair", below_market: "Below market", cant_tell: "Can't tell" };
const STATES = ["Andhra Pradesh","Assam","Bihar","Chhattisgarh","Delhi","Goa","Gujarat","Haryana","Himachal Pradesh","Jharkhand","Karnataka","Kerala","Madhya Pradesh","Maharashtra","Odisha","Punjab","Rajasthan","Tamil Nadu","Telangana","Uttar Pradesh","Uttarakhand","West Bengal"];

function freshness(b: Band): string {
  if (b.sources.every((s) => s.name.includes("starting estimate"))) return "Starting estimate, no live price yet";
  const newest = Math.max(...b.sources.map((s) => new Date(s.observedAt).getTime()));
  const days = Math.max(0, Math.round((Date.now() - newest) / 86400000));
  return `Price seen ${days === 0 ? "today" : days === 1 ? "1 day ago" : `${days} days ago`}`;
}

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, init);
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || "Something went wrong. Please try again.");
  return data as T;
}

/* ───────────────────────── shell ───────────────────────── */

export default function Home() {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [view, setView] = useState<View>("check");
  const [example, setExample] = useState<Check | null>(null);
  const refresh = useCallback(() => api<{ user: User | null }>("/api/auth/me").then((d) => setUser(d.user)).catch(() => setUser(null)), []);
  useEffect(() => { refresh(); }, [refresh]);

  return (
    <>
      <header className="topbar no-print">
        <div className="topbar-in">
          <button className="logo" onClick={() => { setView("check"); setExample(null); }} aria-label="Green Fin X home">
            <Mark /> <span>Green Fin <b>X</b></span>
          </button>
          {user && (
            <nav className="nav">
              <button className={view === "check" ? "on" : ""} onClick={() => setView("check")}>New check</button>
              <button className={view === "history" ? "on" : ""} onClick={() => setView("history")}>History</button>
              <button className={view === "prices" ? "on" : ""} onClick={() => setView("prices")}>Price library</button>
              {user.role === "admin" && <button className={view === "admin" ? "on" : ""} onClick={() => setView("admin")}>Admin</button>}
            </nav>
          )}
          {user && (
            <div className="me">
              {user.picture ? <img src={user.picture} alt="" referrerPolicy="no-referrer" /> : <span className="initial">{user.name.slice(0, 1)}</span>}
              <span className="me-name">{user.name}</span>
              <button className="link" onClick={async () => { await api("/api/auth/logout", { method: "POST" }); setUser(null); setView("check"); }}>Sign out</button>
            </div>
          )}
        </div>
      </header>
      {user === undefined ? <div className="page"><p className="muted">Loading…</p></div>
        : user ? <App user={user} view={view} setView={setView} />
        : example ? <div className="page"><Result c={example} admin={false} readOnly onBack={() => setExample(null)} onDeleted={() => setExample(null)} onUpdated={setExample} /></div>
        : <Landing onSignedIn={refresh} onExample={setExample} />}
    </>
  );
}

function Mark() {
  return (
    <svg width="26" height="26" viewBox="0 0 32 32" aria-hidden>
      <rect width="32" height="32" rx="8" fill="#0b6b43" />
      <path d="M9 21l5-5 4 3 6-8" stroke="#bff0d4" strokeWidth="2.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="24" cy="11" r="2.2" fill="#fff" />
    </svg>
  );
}

/* ───────────────────────── before sign-in ───────────────────────── */

function Landing({ onSignedIn, onExample }: { onSignedIn: () => void; onExample: (c: Check) => void }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const showExample = (kind: "itemised" | "lump") => { setBusy(true); setErr(""); api<Check>(`/api/sample?kind=${kind}`).then((c) => { onExample(c); window.scrollTo(0, 0); }).catch((e) => setErr(e.message)).finally(() => setBusy(false)); };
  return (
    <div className="landing">
      <section className="hero">
        <div className="hero-copy">
          <p className="eyebrow">For banks and NBFCs that finance rooftop solar</p>
          <h1>Know if a solar quote is inflated before you lend.</h1>
          <p className="lead">Upload the installer&apos;s PI. Green Fin X prices every line against dated market prices and tells you how much of the loan is paying for the customer&apos;s own 20%.</p>
          <GoogleButton onSignedIn={onSignedIn} />
        </div>
        <div>
          <ExampleReport />
          <p className="center small" style={{ marginTop: 14 }}><button className="link" disabled={busy} onClick={() => showExample("itemised")}>{busy ? "Opening…" : "Open the full example report →"}</button></p>
          <p className="center small muted">Most PIs give one lump sum? <button className="link" disabled={busy} onClick={() => showExample("lump")}>See how those are checked</button></p>
          {err && <div className="alert">{err}</div>}
        </div>
      </section>

      <section className="how">
        <h2>How a check works</h2>
        <ol className="how-steps">
          <li><span>1</span><div><b>Upload the PI</b><p>A PDF or a phone photo of the installer&apos;s proforma invoice.</p></div></li>
          <li><span>2</span><div><b>Every line is priced</b><p>Panels, inverter, cables and the rest are matched with market prices, each with its source and date.</p></div></li>
          <li><span>3</span><div><b>Get a verdict for the file</b><p>Inflated, fair or low, by how much, and what to ask the installer. Save it as a PDF.</p></div></li>
        </ol>
      </section>
      <footer className="foot">Green Fin X advises the credit team. It does not approve or reject a loan.</footer>
    </div>
  );
}

// A picture of what a report looks like. Static, so nothing on this page pretends to run.
function ExampleReport() {
  const rows = [
    { name: "Solar panels, 50 kW", status: "high", pi: 72, lo: 50, hi: 64 },
    { name: "Inverter", status: "fair", pi: 46, lo: 24, hi: 52 },
    { name: "DC cable", status: "high", pi: 70, lo: 34, hi: 52 },
    { name: "Installation", status: "fair", pi: 44, lo: 22, hi: 52 },
  ];
  return (
    <div className="example" aria-label="Example report">
      <div className="example-tag">Example report · made-up 50 kW quote</div>
      <div className="ex-verdict">
        <span className="chip inflated">Inflated</span>
        <div className="ex-head">₹4.49 L over a fair price</div>
        <div className="ex-sub">29% above market. The loan covers 103% of the real cost.</div>
      </div>
      <div className="ex-rows">
        {rows.map((r) => (
          <div className="ex-row" key={r.name}>
            <span className="ex-name">{r.name}</span>
            <span className="bar"><span className="band" style={{ left: `${r.lo}%`, width: `${r.hi - r.lo}%` }} /><span className={"pin " + r.status} style={{ left: `${r.pi}%` }} /></span>
            <span className={"chip " + r.status}>{statusLabel[r.status]}</span>
          </div>
        ))}
      </div>
      <div className="ex-legend"><span className="band-key" /> fair range <span className="pin-key" /> price in the PI</div>
    </div>
  );
}

type FirebaseCfg = { apiKey: string; authDomain: string; projectId: string; appId: string };

const SIGNIN_ERRORS: Record<string, string> = {
  "auth/popup-closed-by-user": "The sign-in window was closed before it finished.",
  "auth/cancelled-popup-request": "The sign-in window was closed before it finished.",
  "auth/popup-blocked": "Your browser blocked the sign-in window. Allow pop-ups for this site, or open it in Chrome or Safari.",
  "auth/unauthorized-domain": "This site isn't on the sign-in list yet. In Firebase, add it under Authentication, then Settings, then Authorized domains.",
  "auth/operation-not-allowed": "Google sign-in isn't switched on yet. In Firebase, turn it on under Authentication, then Sign-in method.",
  "auth/network-request-failed": "The network dropped during sign-in. Please try again.",
};

function GoogleButton({ onSignedIn }: { onSignedIn: () => void }) {
  const [cfg, setCfg] = useState<FirebaseCfg | null | undefined>(undefined);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => { api<{ firebase: FirebaseCfg | null }>("/api/auth/config").then((d) => setCfg(d.firebase)).catch(() => setCfg(null)); }, []);

  async function signIn() {
    if (!cfg) return;
    setBusy(true); setErr("");
    try {
      const [{ initializeApp, getApps }, { getAuth, GoogleAuthProvider, signInWithPopup, signOut }] = await Promise.all([import("firebase/app"), import("firebase/auth")]);
      const app = getApps()[0] ?? initializeApp(cfg);
      const auth = getAuth(app);
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: "select_account" });
      const cred = await signInWithPopup(auth, provider);
      const idToken = await cred.user.getIdToken();
      await api("/api/auth/firebase", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ idToken }) });
      // The app keeps its own session from here, so the Firebase one isn't needed.
      await signOut(auth).catch(() => {});
      onSignedIn();
    } catch (x) {
      const code = (x as { code?: string }).code ?? "";
      setErr(SIGNIN_ERRORS[code] ?? ((x as Error).message || "Sign-in didn't complete. Please try again."));
    } finally { setBusy(false); }
  }

  return (
    <div className="gbtn-wrap">
      <button className="gbtn" disabled={!cfg || busy} onClick={signIn}><GoogleG /> {busy ? "Signing you in…" : "Continue with Google"}</button>
      <p className="fine">{cfg === null ? "Sign-in is being switched on for this site." : "Test version: sign in with any Google account."}</p>
      {err && <div className="alert">{err}</div>}
    </div>
  );
}

function GoogleG() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden>
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

/* ───────────────────────── signed in ───────────────────────── */

function App({ user, view, setView }: { user: User; view: View; setView: (v: View) => void }) {
  const [check, setCheck] = useState<Check | null>(null);
  const [hist, setHist] = useState<HistRow[]>([]);
  const loadHist = useCallback(() => api<{ checks: HistRow[] }>("/api/check").then((d) => setHist(d.checks)).catch(() => {}), []);
  useEffect(() => { loadHist(); }, [loadHist]);
  const open = (id: string) => api<Check>(`/api/check/${id}`).then((c) => { setCheck(c); setView("check"); window.scrollTo(0, 0); });

  return (
    <div className="page">
      {view === "check" && (check
        ? <Result c={check} admin={user.role === "admin"} onBack={() => setCheck(null)} onDeleted={() => { setCheck(null); loadHist(); }} onUpdated={(c) => { setCheck(c); loadHist(); }} />
        : <NewCheck firstName={user.name.split(" ")[0]} onDone={(c) => { setCheck(c); loadHist(); window.scrollTo(0, 0); }} recent={hist.slice(0, 4)} open={open} showAll={() => setView("history")} />)}
      {view === "history" && <History rows={hist} open={open} />}
      {view === "prices" && <Library />}
      {view === "admin" && user.role === "admin" && <Admin />}
    </div>
  );
}

const STEPS = ["Reading the PI", "Matching each part", "Pricing every line", "Writing the verdict"];

function NewCheck({ firstName, onDone, recent, open, showAll }: { firstName: string; onDone: (c: Check) => void; recent: HistRow[]; open: (id: string) => void; showAll: () => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [over, setOver] = useState(false);
  const [more, setMore] = useState(false);
  const [inputs, setInputs] = useState({ systemKw: "", state: "", dcr: "", loanAmount: "", subsidy: "" });
  const [busy, setBusy] = useState<"" | "check" | "sample">("");
  const [step, setStep] = useState(0);
  const [err, setErr] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const set = (k: keyof typeof inputs) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setInputs({ ...inputs, [k]: e.target.value });

  function pick(f: File | null | undefined) {
    setErr("");
    if (!f) return;
    if (f.size > 4 * 1024 * 1024) { setErr("This file is over 4 MB. Try a smaller PDF or photo."); return; }
    if (!/^(application\/pdf|image\/(jpeg|png|webp))$/.test(f.type)) { setErr("Use a PDF, JPG, PNG or WEBP file."); return; }
    setFile(f);
  }

  async function run(kind: "check" | "sample") {
    setErr(""); setBusy(kind); setStep(0);
    const timer = setInterval(() => setStep((s) => Math.min(s + 1, 2)), kind === "sample" ? 900 : 8000);
    try {
      let c: Check;
      if (kind === "sample") c = await api<Check>("/api/sample?kind=lump");
      else {
        const fd = new FormData();
        fd.append("file", file!);
        Object.entries(inputs).forEach(([k, v]) => v && fd.append(k, v));
        c = await api<Check>("/api/check", { method: "POST", body: fd });
      }
      setStep(3);
      onDone(c);
    } catch (x) { setErr((x as Error).message); } finally { clearInterval(timer); setBusy(""); }
  }

  if (busy) {
    return (
      <div className="panel working">
        <h1>{busy === "sample" ? "Checking the sample PI" : `Checking ${file?.name ?? "the PI"}`}</h1>
        <p className="muted">This usually takes under a minute.</p>
        <ol className="progress">
          {STEPS.map((s, i) => <li key={s} className={i < step ? "done" : i === step ? "now" : ""}><span className="dot" />{s}</li>)}
        </ol>
      </div>
    );
  }

  return (
    <div className="split">
      <div>
        <h1 className="greet">Hi {firstName}, which PI should we check?</h1>
        <div className="panel">
          <div
            className={"drop" + (over ? " over" : "") + (file ? " has" : "")}
            role="button" tabIndex={0}
            onClick={() => fileRef.current?.click()}
            onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") fileRef.current?.click(); }}
            onDragOver={(e) => { e.preventDefault(); setOver(true); }}
            onDragLeave={() => setOver(false)}
            onDrop={(e) => { e.preventDefault(); setOver(false); pick(e.dataTransfer.files?.[0]); }}
          >
            <input ref={fileRef} type="file" accept="application/pdf,image/jpeg,image/png,image/webp" hidden onChange={(e) => pick(e.target.files?.[0])} />
            {file ? (
              <div className="file">
                <FileIcon />
                <div><b>{file.name}</b><div className="muted small">{(file.size / 1024).toFixed(0)} KB · click to choose another</div></div>
              </div>
            ) : (
              <>
                <UploadIcon />
                <b>Drop the installer&apos;s PI here</b>
                <span className="muted">or click to choose a PDF or photo, up to 4 MB</span>
              </>
            )}
          </div>

          <button className="disclose" onClick={() => setMore(!more)} aria-expanded={more}>
            {more ? "−" : "+"} Loan details <span className="muted">(optional, makes the check sharper)</span>
          </button>
          {more && (
            <div className="fields">
              <label>Loan amount (₹)<input inputMode="numeric" value={inputs.loanAmount} onChange={set("loanAmount")} placeholder="80% of the PI if blank" /></label>
              <label>Subsidy expected (₹)<input inputMode="numeric" value={inputs.subsidy} onChange={set("subsidy")} placeholder="None" /></label>
              <label>System size (kW)<input inputMode="decimal" value={inputs.systemKw} onChange={set("systemKw")} placeholder="Read from the PI" /></label>
              <label>State<select value={inputs.state} onChange={set("state")}><option value="">Read from the PI</option>{STATES.map((s) => <option key={s}>{s}</option>)}</select></label>
              <label>Panels<select value={inputs.dcr} onChange={set("dcr")}><option value="">Read from the PI</option><option value="yes">DCR</option><option value="no">Non-DCR</option></select></label>
            </div>
          )}

          <button className="primary wide" disabled={!file} onClick={() => run("check")}>Check this PI</button>
          {err && <div className="alert">{err}</div>}
        </div>
        <p className="muted small center">No PI at hand? <button className="link" onClick={() => run("sample")}>Try a sample PI</button> (<a href="/sample-pi-lumpsum.pdf" target="_blank" rel="noreferrer">see the file</a>)</p>
      </div>

      <aside className="side">
        <h3>Recent checks</h3>
        {recent.length ? (
          <ul className="recent">
            {recent.map((h) => (
              <li key={h.id}><button onClick={() => open(h.id)}>
                <span><b>{h.header?.epcName || h.fileName}</b><span className="muted small">{new Date(h.createdAt).toLocaleDateString("en-IN")}{h.header?.systemKw ? ` · ${h.header.systemKw} kW` : ""}</span></span>
                {h.verdict && <span className={"chip " + h.verdict.label}>{labelText[h.verdict.label]}</span>}
              </button></li>
            ))}
          </ul>
        ) : <p className="muted small">Your checks will show here.</p>}
        {recent.length > 0 && <button className="link small" onClick={showAll}>See all checks</button>}
        <div className="tip">
          <b>What you get</b>
          <ul>
            <li>A verdict: inflated, fair or low, and by how much</li>
            <li>Every line priced, with its source and date</li>
            <li>Whether the loan covers the customer&apos;s 20%</li>
            <li>Questions to put to the installer</li>
          </ul>
        </div>
      </aside>
    </div>
  );
}

function UploadIcon() {
  return <svg width="40" height="40" viewBox="0 0 24 24" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M12 16V4M7 9l5-5 5 5" /><path d="M4 16v3a1 1 0 001 1h14a1 1 0 001-1v-3" /></svg>;
}
function FileIcon() {
  return <svg width="34" height="34" viewBox="0 0 24 24" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M14 3H7a1 1 0 00-1 1v16a1 1 0 001 1h10a1 1 0 001-1V7z" /><path d="M14 3v4h4M9 13h6M9 17h4" /></svg>;
}

/* ───────────────────────── result ───────────────────────── */

function askList(v: Verdict): string[] {
  const asks: string[] = [];
  for (const j of v.lines) {
    if (j.status !== "high" || !j.band) continue;
    const per = j.basisQty ? j.line.amount / j.basisQty : null;
    const unit = unitLabel[j.band.unit] ?? "";
    asks.push(per != null
      ? `${j.line.description}: quoted at ${rate(per)}${unit} against a typical ${rate(j.band.typical)}${unit}. Ask for the supplier invoice or a revised rate.`
      : `${j.line.description}: ${inr(j.overBy)} above a typical price. Ask for the supplier invoice or a revised rate.`);
  }
  for (const p of v.system?.parts ?? []) {
    if (p.status === "high" && p.piAmount != null) asks.push(`${p.label}: ${inr(p.piAmount)} against a fair ${inr(p.fair[0])} to ${inr(p.fair[2])} for this system. Ask for the supplier invoice or a revised rate.`);
  }
  for (const f of v.flags) asks.push(f.message);
  return asks;
}

function verdictLine(v: Verdict): string {
  const m = v.marginCheck;
  if (!m) return "";
  const share = Math.round(m.bankShareOfRealCost * 100);
  if (m.bankShareOfRealCost >= 1) return `The loan of ${lakh(m.loanAmount)}${m.loanAssumed ? " (80% of the PI)" : ""} covers ${share}% of the real cost, so the customer's own share may not exist.`;
  return `The loan of ${lakh(m.loanAmount)}${m.loanAssumed ? " (80% of the PI)" : ""} covers ${share}% of the real cost. The customer's real stake is about ${lakh(m.customerStakeReal)}.`;
}

function Result({ c, admin, onBack, onDeleted, onUpdated, readOnly }: { c: Check; admin: boolean; onBack: () => void; onDeleted: () => void; onUpdated: (c: Check) => void; readOnly?: boolean }) {
  const v = c.verdict;
  const m = v.marginCheck;
  const asks = askList(v);
  const sys = v.system ?? null;
  const [editing, setEditing] = useState(false);
  const required = (v.missing ?? []).filter((x) => x.required);
  const helpful = (v.missing ?? []).filter((x) => !x.required);
  const big = v.label === "inflated"
    ? (sys && sys.assumed.length && v.basis === "system" ? `${inr(sys.piPerKw)}/kW is too high` : `${lakh(v.differenceExGst)} over a fair price`)
    : v.label === "below_market" ? `${lakh(-v.differenceExGst)} under a fair price`
    : v.label === "fair" ? "In line with the market"
    : sys ? "Depends on missing details" : "Not enough to judge";
  const meta = [c.header.epcName ? String(c.header.epcName) : "Installer not named", c.header.systemKw ? `${c.header.systemKw} kW` : null, c.header.state ? String(c.header.state) : null, c.header.documentDate ? `${c.header.documentType === "invoice" ? "Invoice" : c.header.documentType === "quotation" ? "Quote" : "PI"} dated ${c.header.documentDate}` : null].filter(Boolean).join(" · ");

  return (
    <div className="result">
      <div className="result-bar no-print">
        <button className="link" onClick={onBack}>{readOnly ? "← Back" : "← New check"}</button>
        <button className="secondary" onClick={() => window.print()}>Download PDF</button>
      </div>

      {c.sample && <div className="note">{readOnly ? "Example report on a made-up quote (" : "This is a sample PI, a made-up quote ("}<a href={c.file ?? "/sample-pi.pdf"} target="_blank" rel="noreferrer">see the PI</a>).{readOnly ? " Sign in to check your own PIs." : ""}{c.prefilled ? " Its lines were typed in by hand because the AI reader isn't connected yet; the prices, flags and verdict ran for real." : ""}</div>}

      <section className={"verdict " + v.label}>
        <div className="verdict-top">
          <span className={"chip lg " + v.label}>{v.label === "cant_tell" && sys ? "Needs details" : labelText[v.label]}</span>
          <span className="muted small">Confidence {v.confidence} · {v.basis === "system" ? "priced as a whole system, per kW" : `${Math.round(v.judgedShare * 100)}% of the PI's value priced line by line`}</span>
        </div>
        <div className="verdict-big">{big}</div>
        {v.label === "cant_tell" && sys ? <p className="verdict-sub">At {inr(sys.piPerKw)}/kW, this PI could be fair or inflated: a fair price for systems like it runs from {inr(sys.fairPerKw[0])} to {inr(sys.fairPerKw[2])}/kW. Fill in the details below to narrow it.</p>
          : v.label === "cant_tell" ? <p className="verdict-sub">{v.headline}</p>
          : sys && sys.assumed.length && v.basis === "system" ? <p className="verdict-sub">{v.headline}</p>
          : <p className="verdict-sub">{Math.abs(Math.round(v.differencePct * 100))}% {v.differenceExGst >= 0 ? "above" : "below"} market, before GST. {verdictLine(v)}</p>}
        <p className="muted small">{meta}</p>
      </section>

      <div className="kpis">
        <div><span>PI total, before GST</span><b>{inr(v.piTotalExGst)}</b></div>
        {sys ? <div><span>Price per kW, before GST</span><b className={sys.status === "high" ? "bad" : ""}>{inr(sys.piPerKw)}</b><em>fair {inr(sys.fairPerKw[0])} to {inr(sys.fairPerKw[2])}</em></div>
          : <div><span>Fair estimate</span><b>{inr(v.fairTotalExGst)}</b><em>{inr(v.fairRangeExGst[0])} to {inr(v.fairRangeExGst[1])}</em></div>}
        {m && <div><span>Loan covers</span><b className={m.bankShareOfRealCost >= 1 ? "bad" : ""}>{Math.round(m.bankShareOfRealCost * 100)}%</b><em>of the real cost</em></div>}
        {m && <div><span>Customer&apos;s real stake</span><b className={m.customerStakeReal <= 0 ? "bad" : ""}>{inr(m.customerStakeReal)}</b><em>{Math.abs(m.customerStakeReal - m.customerStakeClaimed) < 1 ? "same as the PI shows" : `not ${inr(m.customerStakeClaimed)}`}</em></div>}
      </div>

      {(v.missing?.length ?? 0) > 0 && !editing && (
        <section className="panel gaps no-print">
          <div className="row">
            <h2>{required.length ? `${required.length} detail${required.length > 1 ? "s" : ""} the PI leaves out` : "Make this check sharper"}</h2>
            {(!readOnly || c.sample) && <button className="primary" onClick={() => setEditing(true)}>Fill in the details</button>}
          </div>
          <ul className="gap-list">
            {[...required, ...helpful].map((x) => <li key={x.key} className={x.required ? "req" : ""}><b>{x.label}</b><span className="muted">{x.why}</span></li>)}
          </ul>
          <p className="muted small">{c.sample ? "Try filling them in to see the check change. Nothing is saved." : "Take them from the loan file, or ask the installer. It takes about a minute."}</p>
        </section>
      )}
      {editing && <DetailsForm c={c} onCancel={() => setEditing(false)} onSaved={(n) => { setEditing(false); onUpdated(n); }} />}

      {sys && <SystemPanel sys={sys} itemised={!!v.itemised} />}

      {asks.length > 0 && (
        <section className="panel">
          <h2>What to ask the installer</h2>
          <ol className="asks">{asks.map((a, i) => <li key={i}>{a}</li>)}</ol>
        </section>
      )}

      {c.installerHistory && <div className="note">This installer&apos;s {c.installerHistory.checks} earlier PI{c.installerHistory.checks > 1 ? "s" : ""} ran {c.installerHistory.avgDifferencePct >= 0 ? "+" : ""}{(c.installerHistory.avgDifferencePct * 100).toFixed(0)}% against fair prices on average, and {c.installerHistory.inflated} were inflated.</div>}
      {m?.subsidy ? <div className="note">A subsidy of {inr(m.subsidy)} is expected. Under PM Surya Ghar it reaches the loan account after commissioning, so it doesn&apos;t change the fair cost.</div> : null}

      <section className="panel">
        <div className="row"><h2>{v.itemised ? "Line by line" : "What the PI lists"}</h2><div className="legend"><span className="band-key" /> fair range <span className="pin-key" /> price in the PI</div></div>
        <div className="lines">
          {v.lines.map((j, i) => <LineRow key={i} j={j} />)}
        </div>
      </section>

      {!readOnly && !editing && (v.missing?.length ?? 0) === 0 && !c.sample && <div className="note no-print">All the key details are in. <button className="link" onClick={() => setEditing(true)}>Change the details</button></div>}
      {!readOnly && <section className="panel no-print">
        <Feedback id={c.id} sample={!!c.sample} />
        {!c.sample && (
          <div className="row" style={{ marginTop: 14 }}>
            {admin ? <TestCaseAdd id={c.id} /> : <span />}
            <button className="link danger" onClick={async () => { if (confirm("Delete this check and the line prices saved from it?")) { await api(`/api/check/${c.id}`, { method: "DELETE" }); onDeleted(); } }}>Delete this check</button>
          </div>
        )}
      </section>}

      <p className="muted small">
        {c.readNotes?.length && !c.prefilled ? `Reading notes: ${c.readNotes.join(" ")} ` : ""}
        Green Fin X advises the credit team. It does not approve or reject a loan.
        {c.audit ? ` Check ${c.id}, version ${c.audit.appVersion}, run ${new Date(c.createdAt).toLocaleString("en-IN")}${c.expiresAt ? `, kept until ${new Date(c.expiresAt).toLocaleDateString("en-IN")}` : ""}.` : ""}
      </p>
    </div>
  );
}


const CUSTOMER_OPTS: [string, string][] = [["home", "Home"], ["housing_society", "Housing society"], ["commercial", "Shop or office"], ["industrial", "Factory"], ["institution", "School or hospital"]];
const INVERTER_OPTS: [string, string][] = [["string", "String inverter"], ["optimiser", "With optimisers (e.g. SolarEdge)"], ["micro", "Micro-inverters (e.g. Enphase)"], ["hybrid", "Hybrid, with battery"]];
const STRUCTURE_OPTS: [string, string][] = [["standard", "Standard on the roof"], ["elevated", "Elevated"], ["metal_shed", "On a metal shed roof"], ["ground", "On the ground"], ["carport", "Carport"]];
const PANEL_MAKES = ["Adani", "Waaree", "Premier Energies", "Vikram Solar", "Tata Power Solar", "Renewsys", "Saatvik", "Goldi", "Rayzon", "Emmvee", "Loom Solar", "Luminous", "Havells"];
const INVERTER_MAKES = ["Sungrow", "GoodWe", "Growatt", "Solis", "Huawei", "SolarEdge", "Enphase", "Polycab", "Luminous", "Havells", "Fronius", "SMA", "Deye"];
const SPLIT_LABEL: [keyof Split, string][] = [["panels", "Solar panels"], ["inverter", "Inverter"], ["structure", "Mounting structure"], ["bos", "Cables, boards and earthing"], ["installation", "Installation and approvals"], ["battery", "Battery"]];

function SystemPanel({ sys, itemised }: { sys: SysCheck; itemised: boolean }) {
  const scale = Math.max(...sys.parts.map((p) => Math.max(p.fair[2], p.piAmount ?? 0))) * 1.1 || 1;
  const pct = (n: number) => `${Math.min(100, (n / scale) * 100)}%`;
  const anyAmounts = sys.parts.some((p) => p.piAmount != null);
  return (
    <section className="panel">
      <div className="row"><h2>The whole system, priced per kW</h2><div className="legend"><span className="band-key" /> fair range {anyAmounts && <><span className="pin-key" /> price in the PI</>}</div></div>
      <div className="perkw">
        <div className="perkw-scale">
          <span className="band" style={{ left: `${(sys.fairPerKw[0] / (Math.max(sys.fairPerKw[2], sys.piPerKw) * 1.15)) * 100}%`, width: `${((sys.fairPerKw[2] - sys.fairPerKw[0]) / (Math.max(sys.fairPerKw[2], sys.piPerKw) * 1.15)) * 100}%` }} />
          <span className={"pin " + (sys.status === "high" ? "high" : sys.status === "low" ? "low" : "fair")} style={{ left: `${(sys.piPerKw / (Math.max(sys.fairPerKw[2], sys.piPerKw) * 1.15)) * 100}%` }} />
        </div>
        <p className="small">This PI: <b>{inr(sys.piPerKw)}/kW</b> for {sys.kw} kW. A fair price for this setup: {inr(sys.fairPerKw[0])} to {inr(sys.fairPerKw[2])}/kW{sys.assumed.filter((a) => a !== "battery").length ? "" : `, typically ${inr(sys.fairPerKw[1])}`}.</p>
        {sys.peers ? <p className="small">Similar PIs checked so far ({sys.peers.segment}): median <b>{inr(sys.peers.medianPerKw)}/kW</b> across {sys.peers.count}.</p>
          : <p className="muted small">Comparison with similar PIs starts once three of the same kind and size have been checked.</p>}
        {sys.assumed.length > 0 && <p className="muted small">The range is wide because the PI doesn&apos;t give the {sys.assumed.join(", ")}.</p>}
      </div>
      <h3 style={{ marginTop: 18 }}>{anyAmounts ? "By part" : "What a fair system of this kind is made of"}</h3>
      <div className="lines">
        {sys.parts.map((p) => <PartRow key={p.part} p={p} pct={pct} />)}
      </div>
      {!anyAmounts && !itemised && <p className="muted small" style={{ marginTop: 10 }}>The PI gives one amount for all the material, so no single part can be checked yet. Adding the price of each part shows which one is inflated.</p>}
    </section>
  );
}

function PartRow({ p, pct }: { p: Part; pct: (n: number) => string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={"line " + p.status}>
      <button className="line-main" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span className="line-name"><b>{p.label}</b>{p.assumed.length ? <span className="muted small">depends on the {p.assumed.join(", ")}</span> : null}</span>
        <span className="line-bar"><span className="bar"><span className="band" style={{ left: pct(p.fair[0]), width: `calc(${pct(p.fair[2])} - ${pct(p.fair[0])})` }} />{p.piAmount != null && <span className={"pin " + p.status} style={{ left: pct(p.piAmount) }} />}</span></span>
        <span className="line-amt">{p.piAmount != null ? <b>{inr(p.piAmount)}</b> : <b className="muted">Not split</b>}<span className="muted small">fair {lakh(p.fair[0])}–{lakh(p.fair[2])}</span></span>
        <span className={"chip " + p.status}>{p.piAmount != null ? statusLabel[p.status] : "–"}</span>
      </button>
      {open && (
        <div className="line-more">
          <p>Fair price per kW of system: {inr(p.perKw[0])} to {inr(p.perKw[2])}, typically {inr(p.perKw[1])}, including the installer&apos;s margin.</p>
          <p>{p.basis}.</p>
          <p className="muted">Sources: {p.sources.map((s, k) => <span key={k}>{s.url ? <a href={s.url} target="_blank" rel="noreferrer">{s.name}</a> : s.name} ({s.observedAt}){k < p.sources.length - 1 ? ", " : ""}</span>)}</p>
        </div>
      )}
    </div>
  );
}

function Chips({ value, options, onChange, notSure = true }: { value: string | null; options: [string, string][]; onChange: (v: string | null) => void; notSure?: boolean }) {
  return (
    <div className="chips">
      {options.map(([k, label]) => <button type="button" key={k} className={"chipbtn" + (value === k ? " on" : "")} onClick={() => onChange(k)}>{label}</button>)}
      {notSure && <button type="button" className={"chipbtn" + (value === null ? " on" : "")} onClick={() => onChange(null)}>Not sure</button>}
    </div>
  );
}

function DetailsForm({ c, onCancel, onSaved }: { c: Check; onCancel: () => void; onSaved: (c: Check) => void }) {
  const v = c.verdict;
  const s0 = v.spec as Spec;
  const src = v.specSource ?? {};
  const [f, setF] = useState({
    systemKw: s0?.systemKw ? String(s0.systemKw) : "",
    customerType: s0?.customerType ?? null as string | null,
    panelMake: s0?.panelMake ?? "", panelWp: s0?.panelWp ? String(s0.panelWp) : "",
    panelDcr: s0?.panelDcr === true ? "dcr" : s0?.panelDcr === false ? "ndcr" : null as string | null,
    inverterMake: s0?.inverterMake ?? "", inverterType: s0?.inverterType ?? null as string | null,
    structureType: s0?.structureType ?? null as string | null,
    battery: s0?.batteryKwh ? "yes" : s0?.batteryKwh === 0 ? "no" : null as string | null,
    batteryKwh: s0?.batteryKwh ? String(s0.batteryKwh) : "",
  });
  const [split, setSplit] = useState<Record<string, string>>(Object.fromEntries(Object.entries(c.split ?? {}).map(([k, n]) => [k, String(n)])));
  const [showSplit, setShowSplit] = useState(Object.keys(c.split ?? {}).length > 0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const missingKeys = new Set((v.missing ?? []).map((m) => m.key));
  const tag = (k: keyof Spec) => (src[k] === "pi" ? <span className="from">from the PI</span> : src[k] === "derived" ? <span className="from">worked out</span> : missingKeys.has(k) ? <span className="need">needed</span> : null);
  const toNum = (x: string) => Number(x.replace(/[,₹\s]/g, ""));
  const splitTotal = SPLIT_LABEL.reduce((t, [k]) => t + (toNum(split[k] ?? "") || 0), 0);
  const piTotal = v.piTotalExGst;

  async function save() {
    setBusy(true); setErr("");
    const spec: Record<string, unknown> = {
      systemKw: f.systemKw || undefined, customerType: f.customerType ?? undefined,
      panelMake: f.panelMake || undefined, panelWp: f.panelWp || undefined,
      panelDcr: f.panelDcr === "dcr" ? true : f.panelDcr === "ndcr" ? false : undefined,
      inverterMake: f.inverterMake || undefined, inverterType: f.inverterType ?? undefined,
      structureType: f.structureType ?? undefined,
      batteryKwh: f.battery === "no" ? 0 : f.battery === "yes" && f.batteryKwh ? f.batteryKwh : undefined,
    };
    const body = JSON.stringify({ spec, split: showSplit ? split : {}, kind: c.sampleKind });
    try {
      const n = c.sample
        ? await api<Check>("/api/sample", { method: "POST", headers: { "content-type": "application/json" }, body })
        : await api<Check>(`/api/check/${c.id}/details`, { method: "POST", headers: { "content-type": "application/json" }, body });
      onSaved(n);
    } catch (x) { setErr((x as Error).message); } finally { setBusy(false); }
  }

  return (
    <section className="panel form no-print">
      <h2>Fill in what the PI leaves out</h2>
      <p className="muted small">Anything you&apos;re not sure of can stay as it is. The check uses a wider price range for it.</p>

      <div className="q"><div className="q-label">System size (kW) {tag("systemKw")}</div><input inputMode="decimal" value={f.systemKw} onChange={(e) => setF({ ...f, systemKw: e.target.value })} placeholder="e.g. 50" style={{ maxWidth: 200 }} /></div>
      <div className="q"><div className="q-label">Kind of site {tag("customerType")}</div><Chips value={f.customerType} options={CUSTOMER_OPTS} onChange={(x) => setF({ ...f, customerType: x })} /></div>
      <div className="q"><div className="q-label">Panels {tag("panelDcr")}</div>
        <Chips value={f.panelDcr} options={[["dcr", "DCR (made in India cells)"], ["ndcr", "Non-DCR"]]} onChange={(x) => setF({ ...f, panelDcr: x })} />
        <div className="two">
          <label>Make {tag("panelMake")}<input list="panel-makes" value={f.panelMake} onChange={(e) => setF({ ...f, panelMake: e.target.value })} placeholder="e.g. Waaree" /></label>
          <label>Watts per panel {tag("panelWp")}<input inputMode="numeric" value={f.panelWp} onChange={(e) => setF({ ...f, panelWp: e.target.value })} placeholder="e.g. 580" /></label>
        </div>
        <datalist id="panel-makes">{PANEL_MAKES.map((m) => <option key={m} value={m} />)}</datalist>
      </div>
      <div className="q"><div className="q-label">Inverter {tag("inverterType")}</div>
        <Chips value={f.inverterType} options={INVERTER_OPTS} onChange={(x) => setF({ ...f, inverterType: x })} />
        <div className="two"><label>Make {tag("inverterMake")}<input list="inv-makes" value={f.inverterMake} onChange={(e) => setF({ ...f, inverterMake: e.target.value })} placeholder="e.g. Sungrow" /></label></div>
        <datalist id="inv-makes">{INVERTER_MAKES.map((m) => <option key={m} value={m} />)}</datalist>
      </div>
      <div className="q"><div className="q-label">Mounting structure {tag("structureType")}</div><Chips value={f.structureType} options={STRUCTURE_OPTS} onChange={(x) => setF({ ...f, structureType: x })} /></div>
      <div className="q"><div className="q-label">Battery {tag("batteryKwh")}</div>
        <Chips value={f.battery} options={[["no", "No battery"], ["yes", "Yes"]]} onChange={(x) => setF({ ...f, battery: x })} />
        {f.battery === "yes" && <div className="two"><label>Battery size (kWh)<input inputMode="decimal" value={f.batteryKwh} onChange={(e) => setF({ ...f, batteryKwh: e.target.value })} /></label></div>}
      </div>

      {!v.itemised && (
        <div className="q">
          <button type="button" className="disclose" onClick={() => setShowSplit(!showSplit)} aria-expanded={showSplit}>{showSplit ? "−" : "+"} Split the price by part <span className="muted">(optional, from the installer)</span></button>
          {showSplit && (
            <>
              <div className="fields">
                {SPLIT_LABEL.map(([k, label]) => <label key={k}>{label} (₹ before GST)<input inputMode="numeric" value={split[k] ?? ""} onChange={(e) => setSplit({ ...split, [k]: e.target.value })} /></label>)}
              </div>
              <p className={"small " + (splitTotal && Math.abs(splitTotal - piTotal) > piTotal * 0.02 ? "warn" : "muted")}>Parts add up to {inr(splitTotal)} of the PI&apos;s {inr(piTotal)} before GST.</p>
            </>
          )}
        </div>
      )}

      <div className="row" style={{ justifyContent: "flex-start", marginTop: 8 }}>
        <button className="primary" disabled={busy} onClick={save}>{busy ? "Checking again…" : "Check again with these details"}</button>
        <button className="link" onClick={onCancel}>Cancel</button>
      </div>
      {err && <div className="alert">{err}</div>}
    </section>
  );
}

function LineRow({ j }: { j: JLine }) {
  const [open, setOpen] = useState(false);
  const has = j.fairLow != null && j.fairHigh != null;
  const scale = Math.max(j.line.amount, j.fairHigh ?? 0) * 1.12 || 1;
  const pct = (n: number) => `${Math.min(100, (n / scale) * 100)}%`;
  const per = j.basisQty && j.band ? j.line.amount / j.basisQty : null;
  return (
    <div className={"line " + j.status}>
      <button className="line-main" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span className="line-name"><b>{j.line.description}</b>{j.line.brand ? <span className="muted small">{j.line.brand}</span> : null}</span>
        <span className="line-bar">
          {has ? (
            <span className="bar"><span className="band" style={{ left: pct(j.fairLow!), width: `calc(${pct(j.fairHigh!)} - ${pct(j.fairLow!)})` }} /><span className={"pin " + j.status} style={{ left: pct(j.line.amount) }} /></span>
          ) : <span className="muted small">{/^system_/.test(j.line.category) ? "Priced with the whole system, above" : "No market price for this line"}</span>}
        </span>
        <span className="line-amt"><b>{inr(j.line.amount)}</b>{has ? <span className="muted small">fair {lakh(j.fairLow!)}–{lakh(j.fairHigh!)}</span> : null}</span>
        <span className={"chip " + j.status}>{/^system_/.test(j.line.category) ? "Lump sum" : statusLabel[j.status]}</span>
      </button>
      {open && (
        <div className="line-more">
          {per != null && j.band && <p>Quoted at <b>{rate(per)}{unitLabel[j.band.unit]}</b>; typical is {rate(j.band.typical)}{unitLabel[j.band.unit]} (range {rate(j.band.low)} to {rate(j.band.high)}).{j.overBy ? ` That's ${inr(j.overBy)} over typical.` : ""}</p>}
          {j.band && <p>{j.band.basis}. <span className="muted">{freshness(j.band)}.</span></p>}
          {j.band && <p className="muted">Sources: {j.band.sources.map((s, k) => <span key={k}>{s.url ? <a href={s.url} target="_blank" rel="noreferrer">{s.name}</a> : s.name} ({s.observedAt}){k < j.band!.sources.length - 1 ? ", " : ""}</span>)}</p>}
          {j.note && <p>{j.note}</p>}
        </div>
      )}
    </div>
  );
}

function Feedback({ id, sample }: { id: string; sample: boolean }) {
  const [done, setDone] = useState("");
  const [note, setNote] = useState("");
  const [why, setWhy] = useState(false);
  const send = (rating: string) => (sample ? Promise.resolve() : api(`/api/check/${id}/feedback`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ rating, note }) })).then(() => setDone(rating)).catch((e) => setDone(e.message));
  if (done) return <p className="muted">Thanks, that helps the checker learn.{done === "wrong" && !sample ? " Someone will look at this one." : ""}</p>;
  return (
    <div>
      <div className="row" style={{ justifyContent: "flex-start", gap: 10 }}>
        <b>Was this result right?</b>
        <button className="secondary sm" onClick={() => send("right")}>Yes</button>
        <button className="secondary sm" onClick={() => setWhy(true)}>No</button>
      </div>
      {why && (
        <div className="row" style={{ justifyContent: "flex-start", marginTop: 10 }}>
          <input style={{ maxWidth: 460 }} value={note} onChange={(e) => setNote(e.target.value)} placeholder="What was off? (optional)" />
          <button className="secondary sm" onClick={() => send("wrong")}>Send</button>
        </div>
      )}
    </div>
  );
}

function TestCaseAdd({ id }: { id: string }) {
  const [v, setV] = useState("");
  const [msg, setMsg] = useState("");
  return (
    <div className="row" style={{ justifyContent: "flex-start" }}>
      <input style={{ maxWidth: 240 }} inputMode="numeric" value={v} onChange={(e) => setV(e.target.value)} placeholder="Known fair cost before GST (₹)" />
      <button className="secondary sm" onClick={() => api<{ count: number }>("/api/admin/testcases", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ checkId: id, fairTotalExGst: Number(v.replace(/[,₹\s]/g, "")) }) }).then((d) => setMsg(`Added. Test set has ${d.count}.`)).catch((e) => setMsg(e.message))}>Add to test set</button>
      {msg && <span className="muted small">{msg}</span>}
    </div>
  );
}

/* ───────────────────────── other views ───────────────────────── */

function History({ rows, open }: { rows: HistRow[]; open: (id: string) => void }) {
  return (
    <div>
      <h1 className="greet">Your checks</h1>
      <div className="panel">
        {rows.length ? (
          <ul className="recent big">
            {rows.map((h) => (
              <li key={h.id}><button onClick={() => open(h.id)}>
                <span><b>{h.header?.epcName || h.fileName}</b><span className="muted small">{new Date(h.createdAt).toLocaleString("en-IN")}{h.header?.systemKw ? ` · ${h.header.systemKw} kW` : ""}{h.header?.state ? ` · ${h.header.state}` : ""}</span></span>
                {h.verdict && <span className="hist-right"><span className="muted small">{h.verdict.headline}</span><span className={"chip " + h.verdict.label}>{labelText[h.verdict.label]}</span></span>}
              </button></li>
            ))}
          </ul>
        ) : <p className="muted">No checks yet. Your checks are kept for two years, and you can delete any of them.</p>}
      </div>
    </div>
  );
}

function Library() {
  type Lib = { library: { _id: string; count: number; latest: string; sources: string[] }[]; runs: { at: string; sourceName: string; kept: number; rejected: number; error: string | null }[]; panelPriceByState: { _id: string | null; avgPerWp: number; lines: number; installers: number }[] };
  const [d, setD] = useState<Lib | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => { api<Lib>("/api/prices/summary").then(setD).catch((e) => setErr(e.message)); }, []);
  return (
    <div>
      <h1 className="greet">Price library</h1>
      <p className="muted">The market prices behind every check. Each one keeps its source and the date it was seen.</p>
      {err && <div className="alert">{err}</div>}
      {d && (
        <>
          <div className="panel">
            <h2>Prices by part</h2>
            <table><thead><tr><th>Part</th><th className="num">Prices</th><th>Latest</th><th>Sources</th></tr></thead>
              <tbody>{d.library.map((r) => <tr key={r._id}><td>{r._id.replace(/_/g, " ")}</td><td className="num">{r.count}</td><td>{r.latest}</td><td className="muted small">{r.sources.slice(0, 4).join(", ")}</td></tr>)}</tbody></table>
          </div>
          <div className="panel">
            <h2>Panel prices in checked PIs, by state</h2>
            {d.panelPriceByState.length ? (
              <table><thead><tr><th>State</th><th className="num">Average ₹/Wp</th><th className="num">Lines</th><th className="num">Installers</th></tr></thead>
                <tbody>{d.panelPriceByState.map((r) => <tr key={r._id ?? "?"}><td>{r._id ?? "Not stated"}</td><td className="num">₹{r.avgPerWp.toFixed(1)}</td><td className="num">{r.lines}</td><td className="num">{r.installers}</td></tr>)}</tbody></table>
            ) : <p className="muted small">Fills up as PIs are checked.</p>}
          </div>
          <div className="panel">
            <h2>Latest price collection runs</h2>
            {d.runs.length ? <ul className="muted small">{d.runs.map((r, i) => <li key={i}>{new Date(r.at).toLocaleString("en-IN")}: {r.sourceName}, {r.kept} kept, {r.rejected} rejected{r.error ? `, error: ${r.error}` : ""}</li>)}</ul> : <p className="muted small">No runs yet.</p>}
          </div>
        </>
      )}
    </div>
  );
}

function Admin() {
  type Ev = { cases: number; meanAbsErrorPct: number; withinTenPct: number; labelAgreement: number };
  const [msg, setMsg] = useState("");
  const [key, setKey] = useState("");
  const [ev, setEv] = useState<Ev | null>(null);
  return (
    <div>
      <h1 className="greet">Admin</h1>
      <div className="panel">
        <h2>Tools</h2>
        <div className="row" style={{ justifyContent: "flex-start" }}>
          <button className="secondary" onClick={() => api<{ added: number; total: number }>("/api/admin/seed", { method: "POST" }).then((d) => setMsg(`Starting prices loaded: ${d.added} new of ${d.total}.`)).catch((e) => setMsg(e.message))}>Load starting prices</button>
          <button className="secondary" onClick={() => api<Ev>("/api/admin/eval", { method: "POST" }).then(setEv).catch((e) => setMsg(e.message))}>Run accuracy test</button>
          <button className="secondary" onClick={() => api<{ key: string }>("/api/admin/collector-key").then((d) => setKey(d.key)).catch((e) => setMsg(e.message))}>Show collector key for n8n</button>
        </div>
        {ev && <p className="muted small">Accuracy test on {ev.cases} PIs: fair cost off by {(ev.meanAbsErrorPct * 100).toFixed(1)}% on average, {ev.withinTenPct} within 10%, verdict matched {ev.labelAgreement} of {ev.cases}.</p>}
        {msg && <p className="muted small">{msg}</p>}
        {key && <p className="muted small">Header <b>x-gfx-collector-key</b>, value: <code>{key}</code>. Put it in the n8n credential, then leave this page.</p>}
      </div>
      <div className="panel"><AddPrice /></div>
    </div>
  );
}

function AddPrice() {
  const empty = { category: "panel", brand: "", model: "", panelWp: "", panelTech: "", dcr: "", inverterKw: "", cableSqmm: "", cableCores: "", packCount: "", lengthMetres: "", price: "", priceUnit: "per_item", priceIncludesGst: true, sourceKind: "retailer", sourceName: "", sourceUrl: "", observedAt: new Date().toISOString().slice(0, 10), note: "" };
  const [f, setF] = useState(empty);
  const [msg, setMsg] = useState("");
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.type === "checkbox" ? (e.target as HTMLInputElement).checked : e.target.value });
  const save = () => api<{ priceExGst: number; unit: string; rejected: boolean; reason: string | null }>("/api/admin/prices", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(f) })
    .then((d) => { setMsg(d.rejected ? `Saved but rejected: ${d.reason}` : `Saved: ₹${d.priceExGst.toFixed(2)} ${d.unit.replace("_", " ")} before GST.`); setF({ ...empty, sourceName: f.sourceName, sourceUrl: f.sourceUrl, sourceKind: f.sourceKind }); })
    .catch((e) => setMsg(e.message));
  return (
    <>
      <h2>Add a price by hand</h2>
      <p className="muted small">For a distributor&apos;s list or a page that doesn&apos;t allow automatic collection. Every price keeps its source and date.</p>
      <div className="fields">
        <label>Part<select value={f.category} onChange={set("category")}>{["panel","inverter","dc_cable","ac_cable","acdb_dcdb","structure","earthing","lightning_arrester","copper_index","aluminium_index","steel_index"].map((c) => <option key={c}>{c}</option>)}</select></label>
        <label>Brand<input value={f.brand} onChange={set("brand")} /></label>
        <label>Model<input value={f.model} onChange={set("model")} /></label>
        {f.category === "panel" && <><label>Wp per panel<input value={f.panelWp} onChange={set("panelWp")} /></label><label>Type<select value={f.panelTech} onChange={set("panelTech")}><option value="">Unknown</option><option value="topcon">TOPCon</option><option value="perc">PERC</option><option value="hjt">HJT</option></select></label><label>DCR<select value={f.dcr} onChange={set("dcr")}><option value="">Not stated</option><option value="yes">DCR</option><option value="no">Non-DCR</option></select></label></>}
        {f.category === "inverter" && <label>Inverter kW<input value={f.inverterKw} onChange={set("inverterKw")} /></label>}
        {f.category.endsWith("cable") && <><label>Sq mm<input value={f.cableSqmm} onChange={set("cableSqmm")} /></label><label>Cores<input value={f.cableCores} onChange={set("cableCores")} /></label><label>Metres in price<input value={f.lengthMetres} onChange={set("lengthMetres")} /></label></>}
        <label>Items in price<input value={f.packCount} onChange={set("packCount")} placeholder="1" /></label>
        <label>Price (₹)<input value={f.price} onChange={set("price")} /></label>
        <label>Price is<select value={f.priceUnit} onChange={set("priceUnit")}><option value="per_item">per item or pack</option><option value="per_wp">per Wp</option><option value="per_m">per metre</option><option value="per_kg">per kg</option><option value="per_kw">per kW</option></select></label>
        <label className="check"><input type="checkbox" checked={f.priceIncludesGst} onChange={set("priceIncludesGst")} /> Price includes GST</label>
        <label>Source kind<select value={f.sourceKind} onChange={set("sourceKind")}><option value="retailer">Distributor or retailer</option><option value="brand">Brand</option><option value="marketplace">Marketplace</option><option value="report">Market report</option><option value="index">Metal index</option></select></label>
        <label>Source name<input value={f.sourceName} onChange={set("sourceName")} /></label>
        <label>Source link (https)<input value={f.sourceUrl} onChange={set("sourceUrl")} /></label>
        <label>Date seen<input type="date" value={f.observedAt} onChange={set("observedAt")} /></label>
      </div>
      <button className="secondary" onClick={save}>Save price</button>
      {msg && <p className="muted small">{msg}</p>}
    </>
  );
}
