"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type User = { id: string; email: string; name: string; org: string; role: string; freeEmail: boolean };
type Band = { low: number; typical: number; high: number; unit: string; basis: string; confidence: string; sources: { name: string; url?: string | null; observedAt: string }[]; ceiling?: number | null };
type JLine = { line: { description: string; category: string; brand?: string | null; quantity?: number | null; unit?: string | null; amount: number }; basisQty: number | null; band: Band | null; fairLow: number | null; fairTypical: number | null; fairHigh: number | null; status: string; overBy: number | null; note: string };
type Verdict = {
  label: string; headline: string; piTotalExGst: number; fairTotalExGst: number; fairRangeExGst: [number, number];
  differenceExGst: number; differencePct: number; confidence: string; judgedShare: number;
  marginCheck: null | { piGrandTotal: number; loanAmount: number; loanAssumed: boolean; fairCostInclGst: number; bankShareOfRealCost: number; customerStakeClaimed: number; customerStakeReal: number };
  lines: JLine[]; flags: { code: string; severity: string; message: string }[];
};
type Check = { id: string; header: Record<string, unknown>; readNotes: string[]; verdict: Verdict; createdAt: string; fileName?: string };
type HistRow = { id: string; fileName: string; createdAt: string; header?: { epcName?: string; systemKw?: number; state?: string }; verdict?: { label: string; headline: string } };

const inr = (n: number | null | undefined) => (n == null ? "–" : "₹" + Math.round(n).toLocaleString("en-IN"));
const unitLabel: Record<string, string> = { per_wp: "/Wp", per_unit: " each", per_m: "/m", per_kg: "/kg", per_kw: "/kW of system" };
const statusLabel: Record<string, string> = { fair: "Fair", high: "High", low: "Low", cant_judge: "Can't judge" };
const labelText: Record<string, string> = { inflated: "Inflated", fair: "Fair", below_market: "Below market", cant_tell: "Can't tell" };
const STATES = ["Andhra Pradesh","Assam","Bihar","Chhattisgarh","Delhi","Goa","Gujarat","Haryana","Himachal Pradesh","Jharkhand","Karnataka","Kerala","Madhya Pradesh","Maharashtra","Odisha","Punjab","Rajasthan","Tamil Nadu","Telangana","Uttar Pradesh","Uttarakhand","West Bengal"];

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, init);
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || "Something went wrong. Please try again.");
  return data as T;
}

export default function Home() {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  useEffect(() => { api<{ user: User | null }>("/api/auth/me").then((d) => setUser(d.user)).catch(() => setUser(null)); }, []);
  return (
    <main>
      <header className="top">
        <div>
          <div className="brand">Green<span>Fin</span>X</div>
          <div className="sub">Check a solar PI for inflated prices, line by line</div>
        </div>
        {user && (
          <div className="row no-print">
            <span className="small">{user.name}, {user.org}</span>
            <button className="ghost" onClick={async () => { await api("/api/auth/logout", { method: "POST" }); setUser(null); }}>Sign out</button>
          </div>
        )}
      </header>
      {user === undefined ? <p className="sub">Loading…</p> : user ? <Workspace user={user} /> : <SignIn onDone={setUser} />}
    </main>
  );
}

function SignIn({ onDone }: { onDone: (u: User) => void }) {
  const [mode, setMode] = useState<"in" | "up">("in");
  const [f, setF] = useState({ name: "", org: "", email: "", password: "" });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setErr(""); setBusy(true);
    try {
      await api(mode === "in" ? "/api/auth/login" : "/api/auth/signup", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(f) });
      const d = await api<{ user: User }>("/api/auth/me");
      onDone(d.user);
    } catch (x) { setErr((x as Error).message); } finally { setBusy(false); }
  }
  return (
    <>
      <div className="card">
        <h1>Is this PI inflated?</h1>
        <p className="sub">Upload the PI an installer shared. Green Fin X reads every line, compares it with dated market prices, and shows how much of the bank&apos;s money covers the customer&apos;s 20%.</p>
      </div>
      <form className="card" onSubmit={submit} style={{ maxWidth: 460 }}>
        <div className="tabs">
          <button type="button" className={mode === "in" ? "on" : ""} onClick={() => setMode("in")}>Sign in</button>
          <button type="button" className={mode === "up" ? "on" : ""} onClick={() => setMode("up")}>Create account</button>
        </div>
        {mode === "up" && (
          <>
            <label>Your name</label><input value={f.name} onChange={set("name")} required autoComplete="name" />
            <div style={{ height: 10 }} />
            <label>Bank, NBFC or institution</label><input value={f.org} onChange={set("org")} required autoComplete="organization" />
            <div style={{ height: 10 }} />
          </>
        )}
        <label>Work email</label><input type="email" value={f.email} onChange={set("email")} required autoComplete="email" />
        <div style={{ height: 10 }} />
        <label>Password{mode === "up" ? " (at least 10 characters)" : ""}</label>
        <input type="password" value={f.password} onChange={set("password")} required minLength={mode === "up" ? 10 : 1} autoComplete={mode === "in" ? "current-password" : "new-password"} />
        <div style={{ height: 14 }} />
        <button disabled={busy}>{busy ? "Please wait…" : mode === "in" ? "Sign in" : "Create account"}</button>
        {err && <div className="err">{err}</div>}
        <p className="small" style={{ marginTop: 12 }}>Google sign-in comes once the greenfinx.in domain is set up.</p>
      </form>
    </>
  );
}

const STEPS = ["Reading PI", "Matching parts", "Pricing", "Verdict"];

function Workspace({ user }: { user: User }) {
  const [file, setFile] = useState<File | null>(null);
  const [over, setOver] = useState(false);
  const [inputs, setInputs] = useState({ systemKw: "", state: "", dcr: "", loanAmount: "" });
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState(0);
  const [err, setErr] = useState("");
  const [check, setCheck] = useState<Check | null>(null);
  const [hist, setHist] = useState<HistRow[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);

  const loadHist = useCallback(() => api<{ checks: HistRow[] }>("/api/check").then((d) => setHist(d.checks)).catch(() => {}), []);
  useEffect(() => { loadHist(); }, [loadHist]);

  async function run() {
    if (!file) return;
    setErr(""); setBusy(true); setCheck(null); setStep(0);
    const timer = setInterval(() => setStep((s) => Math.min(s + 1, 2)), 9000);
    try {
      const fd = new FormData();
      fd.append("file", file);
      Object.entries(inputs).forEach(([k, v]) => v && fd.append(k, v));
      const d = await api<Check>("/api/check", { method: "POST", body: fd });
      setStep(3); setCheck(d); loadHist();
    } catch (x) { setErr((x as Error).message); } finally { clearInterval(timer); setBusy(false); }
  }

  return (
    <>
      {user.freeEmail && <div className="card small">You signed up with a personal email. Funder accounts will need a work email once verification is switched on.</div>}
      <div className="card no-print">
        <h2>Check a PI</h2>
        <div
          className={"drop" + (over ? " over" : "")}
          onClick={() => fileRef.current?.click()}
          onDragOver={(e) => { e.preventDefault(); setOver(true); }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files?.[0]; if (f) setFile(f); }}
        >
          {file ? <b>{file.name}</b> : <span>Drop the PI here, or click to choose a PDF or photo (up to 4 MB)</span>}
          <input ref={fileRef} type="file" accept="application/pdf,image/jpeg,image/png,image/webp" hidden onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        </div>
        <p className="small">Optional, but sharpens the check:</p>
        <div className="grid">
          <div><label>System size (kW)</label><input inputMode="decimal" value={inputs.systemKw} onChange={(e) => setInputs({ ...inputs, systemKw: e.target.value })} placeholder="From the PI" /></div>
          <div><label>State</label><select value={inputs.state} onChange={(e) => setInputs({ ...inputs, state: e.target.value })}><option value="">From the PI</option>{STATES.map((s) => <option key={s}>{s}</option>)}</select></div>
          <div><label>Panels DCR?</label><select value={inputs.dcr} onChange={(e) => setInputs({ ...inputs, dcr: e.target.value })}><option value="">From the PI</option><option value="yes">DCR</option><option value="no">Non-DCR</option></select></div>
          <div><label>Loan amount (₹)</label><input inputMode="numeric" value={inputs.loanAmount} onChange={(e) => setInputs({ ...inputs, loanAmount: e.target.value })} placeholder="80% of PI if blank" /></div>
        </div>
        <div style={{ height: 14 }} />
        <button onClick={run} disabled={!file || busy}>{busy ? "Checking…" : "Check this PI"}</button>
        {busy && <div className="steps">{STEPS.map((s, i) => <span key={s} className={"step" + (i <= step ? " on" : "")}>{s}</span>)}</div>}
        {err && <div className="err">{err}</div>}
      </div>

      {check && <Result c={check} />}

      <div className="card no-print">
        <h2>Past checks</h2>
        {hist.length ? (
          <table className="hist"><tbody>
            {hist.map((h) => (
              <tr key={h.id}>
                <td><button onClick={() => api<Check>(`/api/check/${h.id}`).then(setCheck)}>{h.header?.epcName || h.fileName}</button><div className="small">{new Date(h.createdAt).toLocaleString("en-IN")}{h.header?.systemKw ? ` · ${h.header.systemKw} kW` : ""}{h.header?.state ? ` · ${h.header.state}` : ""}</div></td>
                <td className="num">{h.verdict && <span className={"pill " + h.verdict.label}>{labelText[h.verdict.label]}</span>}</td>
              </tr>
            ))}
          </tbody></table>
        ) : <p className="small">No checks yet.</p>}
      </div>
      <Library />
      {user.role === "admin" && <Admin />}
    </>
  );
}

function Admin() {
  const [msg, setMsg] = useState("");
  const [key, setKey] = useState("");
  return (
    <div className="card no-print">
      <h2>Admin</h2>
      <div className="row" style={{ justifyContent: "flex-start" }}>
        <button className="ghost" onClick={() => api<{ added: number; total: number }>("/api/admin/seed", { method: "POST" }).then((d) => setMsg(`Starting prices loaded: ${d.added} new of ${d.total}.`)).catch((e) => setMsg(e.message))}>Load starting prices</button>
        <button className="ghost" onClick={() => api<{ key: string }>("/api/admin/collector-key").then((d) => setKey(d.key)).catch((e) => setMsg(e.message))}>Show collector key for n8n</button>
      </div>
      {msg && <p className="small">{msg}</p>}
      {key && <p className="small">Header <b>x-gfx-collector-key</b>, value: <code>{key}</code>. Paste it into the n8n credential, then hide this page.</p>}
    </div>
  );
}

function Result({ c }: { c: Check }) {
  const v = c.verdict;
  const m = v.marginCheck;
  return (
    <div className={"card verdict " + v.label}>
      <div className="row">
        <div>
          <span className={"pill " + v.label}>{labelText[v.label]}</span>
          <span className="pill">Confidence: {v.confidence}</span>
          <span className="pill">{Math.round(v.judgedShare * 100)}% of value priced</span>
        </div>
        <button className="ghost no-print" onClick={() => window.print()}>Save as PDF</button>
      </div>
      <div className="headline">{v.headline}</div>
      <div className="small">{String(c.header.epcName ?? "Installer not named")} · {c.header.systemKw ? `${c.header.systemKw} kW` : "size not found"} · {String(c.header.state ?? "state not found")} · {String(c.header.documentDate ?? "date not found")}</div>

      <div className="stats">
        <div className="stat"><b>{inr(v.piTotalExGst)}</b><span>PI total before GST</span></div>
        <div className="stat"><b>{inr(v.fairTotalExGst)}</b><span>Fair total before GST ({inr(v.fairRangeExGst[0])} to {inr(v.fairRangeExGst[1])})</span></div>
        {m && <div className="stat"><b>{Math.round(m.bankShareOfRealCost * 100)}%</b><span>of the real cost covered by the loan of {inr(m.loanAmount)}{m.loanAssumed ? " (assumed 80%)" : ""}</span></div>}
        {m && <div className="stat"><b>{inr(m.customerStakeReal)}</b><span>Customer&apos;s real stake, not {inr(m.customerStakeClaimed)}</span></div>}
      </div>

      {v.flags.length > 0 && (
        <>
          <h2>Red flags</h2>
          <ul className="flags">{v.flags.map((f, i) => <li key={i} className={f.severity}>{f.message}</li>)}</ul>
        </>
      )}

      <h2>Line by line</h2>
      <div className="scroll">
        <table>
          <thead><tr><th>Item</th><th className="num">PI amount</th><th className="num">Fair range</th><th>Status</th><th>Price used</th></tr></thead>
          <tbody>
            {v.lines.map((j, i) => (
              <tr key={i}>
                <td>{j.line.description}{j.line.brand ? <div className="small">{j.line.brand}</div> : null}</td>
                <td className="num">{inr(j.line.amount)}{j.basisQty && j.band ? <div className="small">{inr(j.line.amount / j.basisQty)}{unitLabel[j.band.unit]}</div> : null}</td>
                <td className="num">{j.fairLow != null ? `${inr(j.fairLow)} to ${inr(j.fairHigh)}` : "–"}{j.band ? <div className="small">{inr(j.band.typical)}{unitLabel[j.band.unit]} typical</div> : null}</td>
                <td><span className={"pill " + j.status}>{statusLabel[j.status]}</span>{j.overBy ? <div className="small">{inr(j.overBy)} over typical</div> : null}</td>
                <td className="small">
                  {j.band ? <>{j.band.basis}. {j.band.confidence === "low" ? "Estimated. " : ""}{j.band.sources.map((s, k) => <span key={k}>{s.url ? <a href={s.url} target="_blank" rel="noreferrer">{s.name}</a> : s.name} ({s.observedAt}){k < j.band!.sources.length - 1 ? ", " : ""}</span>)}</> : null}
                  {j.note ? <div>{j.note}</div> : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {c.readNotes?.length > 0 && <p className="small">Reading notes: {c.readNotes.join(" ")}</p>}
      <p className="small">Green Fin X advises the credit team. It does not approve or reject a loan. Prices are before GST unless stated.</p>
    </div>
  );
}

function Library() {
  type Lib = { library: { _id: string; count: number; latest: string; sources: string[] }[]; runs: { at: string; sourceName: string; kept: number; rejected: number; error: string | null }[]; panelPriceByState: { _id: string | null; avgPerWp: number; lines: number; installers: number }[] };
  const [d, setD] = useState<Lib | null>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => { if (open && !d) api<Lib>("/api/prices/summary").then(setD).catch(() => {}); }, [open, d]);
  return (
    <div className="card no-print">
      <div className="row"><h2 style={{ margin: 0 }}>Price library</h2><button className="ghost" onClick={() => setOpen(!open)}>{open ? "Hide" : "Show"}</button></div>
      {open && d && (
        <>
          <table style={{ marginTop: 12 }}><thead><tr><th>Part</th><th className="num">Prices</th><th>Latest</th><th>Sources</th></tr></thead>
            <tbody>{d.library.map((r) => <tr key={r._id}><td>{r._id}</td><td className="num">{r.count}</td><td>{r.latest}</td><td className="small">{r.sources.slice(0, 4).join(", ")}</td></tr>)}</tbody></table>
          <h2 style={{ marginTop: 16 }}>Panel prices in uploaded PIs, by state</h2>
          {d.panelPriceByState.length ? (
            <table><thead><tr><th>State</th><th className="num">Average ₹/Wp</th><th className="num">Lines</th><th className="num">Installers</th></tr></thead>
              <tbody>{d.panelPriceByState.map((r) => <tr key={r._id ?? "?"}><td>{r._id ?? "Not stated"}</td><td className="num">₹{r.avgPerWp.toFixed(1)}</td><td className="num">{r.lines}</td><td className="num">{r.installers}</td></tr>)}</tbody></table>
          ) : <p className="small">Fills up as PIs are checked.</p>}
          <h2 style={{ marginTop: 16 }}>Latest collector runs</h2>
          {d.runs.length ? <ul className="small">{d.runs.map((r, i) => <li key={i}>{new Date(r.at).toLocaleString("en-IN")}: {r.sourceName}, {r.kept} kept, {r.rejected} rejected{r.error ? `, error: ${r.error}` : ""}</li>)}</ul> : <p className="small">No runs yet.</p>}
        </>
      )}
    </div>
  );
}
