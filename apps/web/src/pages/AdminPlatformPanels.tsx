import { useEffect, useState } from "react";
import { api } from "../lib/api";

export function AdminPlatformPanels({
  section,
  onError,
  onNotice,
}: {
  section: string;
  onError: (message: string) => void;
  onNotice: (message: string) => void;
}) {
  const [data, setData] = useState<any>(null);
  const [form, setForm] = useState<Record<string, string>>({});

  async function load() {
    try {
      if (section === "handoffs") setData(await api("/api/admin/handoffs"));
      if (section === "payouts") setData(await api("/api/admin/payouts"));
      if (section === "chargebacks") setData(await api("/api/admin/chargebacks"));
      if (section === "finance") setData(await api("/api/admin/finance?days=30"));
      if (section === "safety") setData(await api("/api/admin/safety"));
      if (section === "media") setData(await api("/api/admin/media"));
      if (section === "growth") setData(await api("/api/admin/growth"));
      if (section === "geo") setData(await api("/api/admin/geo"));
      if (section === "mobile") setData(await api("/api/admin/mobile"));
      if (section === "dataops") setData(await api("/api/admin/data-ops"));
      if (section === "sla") setData(await api("/api/admin/sla"));
      if (section === "feedback") setData(await api("/api/admin/feedback"));
      if (section === "integrations") setData(await api("/api/admin/integrations"));
    } catch (err) {
      onError(err instanceof Error ? err.message : "Could not load this panel");
    }
  }

  useEffect(() => {
    void load();
  }, [section]);

  async function run(work: () => Promise<void>) {
    try {
      await work();
      await load();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Could not complete that action");
    }
  }

  if (!data) return <div className="card"><p className="muted">Loading…</p></div>;

  if (section === "handoffs") {
    return (
      <div className="card">
        <h2>Handoffs and escrow</h2>
        <input placeholder="Reason" value={form.reason || ""} onChange={(e) => setForm({ ...form, reason: e.target.value })} />
        {(data.jobs || []).map((job: any) => (
          <div key={job.id} className="card">
            <p>{job.title} · {job.status} · PIN {job.pin || "none"} · {job.paymentStatus}</p>
            <button className="btn secondary" onClick={() => void run(async () => { const result = await api<any>(`/api/admin/handoffs/jobs/${job.id}/reset-pin`, { method: "POST", body: JSON.stringify({ reason: form.reason || "Reset PIN" }) }); onNotice(`New PIN ${result.pin}`); })}>Reset PIN</button>
            <button className="btn" onClick={() => void run(async () => { await api(`/api/admin/handoffs/jobs/${job.id}/confirm`, { method: "POST", body: JSON.stringify({ reason: form.reason || "Manual confirm" }) }); })}>Confirm handoff</button>
            <button className="btn secondary" onClick={() => void run(async () => { await api(`/api/admin/handoffs/jobs/${job.id}/void`, { method: "POST", body: JSON.stringify({ reason: form.reason || "Void handoff" }) }); })}>Void</button>
            <button className="btn secondary" onClick={() => void run(async () => { await api(`/api/admin/handoffs/jobs/${job.id}/escrow`, { method: "POST", body: JSON.stringify({ action: "hold", reason: form.reason || "Hold escrow" }) }); })}>Hold escrow</button>
            <button className="btn" onClick={() => void run(async () => { await api(`/api/admin/handoffs/jobs/${job.id}/escrow`, { method: "POST", body: JSON.stringify({ action: "release", reason: form.reason || "Release escrow" }) }); })}>Release escrow</button>
          </div>
        ))}
        {(data.orders || []).map((order: any) => (
          <div key={order.id} className="card">
            <p>{order.title} · {order.status} · PIN {order.pin || "none"}</p>
            <button className="btn secondary" onClick={() => void run(async () => { await api(`/api/admin/handoffs/orders/${order.id}/reset-pin`, { method: "POST", body: JSON.stringify({ reason: form.reason || "Reset PIN" }) }); })}>Reset PIN</button>
            <button className="btn" onClick={() => void run(async () => { await api(`/api/admin/handoffs/orders/${order.id}/confirm`, { method: "POST", body: JSON.stringify({ reason: form.reason || "Manual confirm" }) }); })}>Confirm</button>
          </div>
        ))}
      </div>
    );
  }

  if (section === "payouts") {
    return (
      <div className="card">
        <h2>Payouts and Connect accounts</h2>
        {(data.accounts || []).map((account: any) => (
          <div key={account.id} className="card">
            <p>{account.name} · {account.payoutAccountStatus} · hold {account.payoutHold ? "on" : "off"}</p>
            <p className="muted">Requirements: {(account.requirements || []).join(", ") || "none"} {account.disabledReason}</p>
            {(account.ledger || []).map((row: any) => <p key={row.id}>{row.amount} · {row.status}</p>)}
            <button className="btn secondary" onClick={() => void run(async () => { await api(`/api/admin/payouts/${account.id}/hold`, { method: "POST", body: JSON.stringify({ hold: !account.payoutHold, reason: "Owner payout review" }) }); })}>{account.payoutHold ? "Release payouts" : "Hold payouts"}</button>
          </div>
        ))}
      </div>
    );
  }

  if (section === "chargebacks") {
    return (
      <div className="card">
        <h2>Disputes and chargebacks</h2>
        {(data.jobDisputes || []).map((item: any) => <p key={item.id}>{item.title} · {item.status} · SLA {new Date(item.slaDueAt).toLocaleString()}</p>)}
        {(data.chargebacks || []).map((item: any) => (
          <div key={item.id} className="card">
            <p>{item.paymentKind} · {item.status} · deadline {item.deadlineAt || "none"}</p>
            <textarea value={form[`ev-${item.id}`] || ""} onChange={(e) => setForm({ ...form, [`ev-${item.id}`]: e.target.value })} />
            <button className="btn" onClick={() => void run(async () => { await api(`/api/admin/chargebacks/${item.id}/evidence`, { method: "POST", body: JSON.stringify({ evidence: form[`ev-${item.id}`] || "Evidence packet from Bunny records" }) }); })}>Submit evidence</button>
          </div>
        ))}
      </div>
    );
  }

  if (section === "finance") {
    return (
      <div className="card">
        <h2>Taxes and finance · last {data.rangeDays} days</h2>
        <p>USD membership revenue ${data.membershipRevenue}</p>
        <p>USD job GMV ${data.jobGmv} · refunds ${data.jobRefunds}</p>
        <p>USD marketplace GMV ${data.marketplaceGmv} · refunds ${data.marketplaceRefunds}</p>
        {Object.entries(data.byCurrency || {}).map(([currency, totals]: [string, any]) => (
          <p key={currency}>{currency}: membership {totals.membershipRevenue} · jobs {totals.jobGmv} · marketplace {totals.marketplaceGmv}</p>
        ))}
        <p>Fees ${data.fees}</p>
        <p className="muted">{data.taxNote}</p>
      </div>
    );
  }

  if (section === "safety") {
    return (
      <div className="card">
        <h2>Safety incidents and legal requests</h2>
        <input placeholder="Incident summary" value={form.summary || ""} onChange={(e) => setForm({ ...form, summary: e.target.value })} />
        <button className="btn" onClick={() => void run(async () => { await api("/api/admin/safety", { method: "POST", body: JSON.stringify({ kind: "in_person", summary: form.summary || "Safety incident" }) }); })}>Open incident</button>
        <input placeholder="Agency" value={form.agency || ""} onChange={(e) => setForm({ ...form, agency: e.target.value })} />
        <input placeholder="Legal subject" value={form.subject || ""} onChange={(e) => setForm({ ...form, subject: e.target.value })} />
        <button className="btn secondary" onClick={() => void run(async () => { await api("/api/admin/legal", { method: "POST", body: JSON.stringify({ agency: form.agency || "Counsel", requestType: "preservation", subject: form.subject || "Legal request" }) }); })}>Log legal request</button>
        {(data.incidents || []).map((item: any) => <p key={item.id}>{item.kind} · {item.summary} · SLA {item.slaDueAt}</p>)}
        {(data.legal || []).map((item: any) => <p key={item.id}>{item.agency} · {item.subject} · hold {item.legalHold ? "on" : "off"}</p>)}
      </div>
    );
  }

  if (section === "media") {
    return (
      <div className="card">
        <h2>Media library</h2>
        {(data.items || []).map((item: any) => <p key={`${item.type}-${item.id}`}>{item.type} · {item.user} · {item.label} {item.legalHold ? "· legal hold" : ""}</p>)}
        <h3>Flagged media</h3>
        {(data.flags || []).map((flag: any) => <p key={flag.id}>{flag.mediaType} · {flag.reason}</p>)}
      </div>
    );
  }

  if (section === "growth") {
    return (
      <div className="card">
        <h2>Growth and marketing</h2>
        <p>Referrals {data.referralCount}</p>
        <input placeholder="Waitlist email" value={form.email || ""} onChange={(e) => setForm({ ...form, email: e.target.value })} />
        <button className="btn" onClick={() => void run(async () => { await api("/api/admin/growth/waitlist", { method: "POST", body: JSON.stringify({ email: form.email }) }); })}>Add waitlist</button>
        <input placeholder="Job or listing id" value={form.featureId || ""} onChange={(e) => setForm({ ...form, featureId: e.target.value })} />
        <button className="btn secondary" onClick={() => void run(async () => { await api("/api/admin/growth/feature", { method: "POST", body: JSON.stringify({ kind: "job", id: form.featureId, featured: true }) }); })}>Feature job</button>
        {(data.waitlist || []).map((item: any) => <p key={item.id}>{item.email}</p>)}
        {(data.campaigns || []).map((item: any) => <p key={item.campaign}>{item.campaign}: {item._count?.campaign}</p>)}
      </div>
    );
  }

  if (section === "geo") {
    return (
      <div className="card">
        <h2>Geography and localization</h2>
        <input placeholder="Country code" value={form.code || "US"} onChange={(e) => setForm({ ...form, code: e.target.value })} />
        <button className="btn" onClick={() => void run(async () => { await api(`/api/admin/geo/country/${form.code || "US"}`, { method: "PUT", body: JSON.stringify({ enabled: true }) }); })}>Enable country</button>
        <input placeholder="Locale" value={form.locale || "en"} onChange={(e) => setForm({ ...form, locale: e.target.value })} />
        <input placeholder="Key" value={form.key || ""} onChange={(e) => setForm({ ...form, key: e.target.value })} />
        <input placeholder="Value" value={form.value || ""} onChange={(e) => setForm({ ...form, value: e.target.value })} />
        <button className="btn secondary" onClick={() => void run(async () => { await api("/api/admin/geo/translations", { method: "PUT", body: JSON.stringify({ locale: form.locale || "en", key: form.key, value: form.value }) }); })}>Save string</button>
        {(data.translations || []).map((item: any) => <p key={item.id}>{item.locale} · {item.key}: {item.value}</p>)}
      </div>
    );
  }

  if (section === "mobile") {
    return (
      <div className="card">
        <h2>Mobile app ops</h2>
        <p>Minimum version {data.minAppVersion}</p>
        <input placeholder="Push title" value={form.title || ""} onChange={(e) => setForm({ ...form, title: e.target.value })} />
        <textarea placeholder="Push body" value={form.body || ""} onChange={(e) => setForm({ ...form, body: e.target.value })} />
        <button className="btn" onClick={() => void run(async () => { await api("/api/admin/mobile/push", { method: "POST", body: JSON.stringify({ audience: "all_users", title: form.title, body: form.body }) }); })}>Send push</button>
        <textarea placeholder="Play tester notes" value={form.notes || data.testerNotes || ""} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
        <button className="btn secondary" onClick={() => void run(async () => { await api("/api/admin/mobile/tester-notes", { method: "PUT", body: JSON.stringify({ notes: form.notes || "" }) }); })}>Save tester notes</button>
        {(data.pushes || []).map((item: any) => <p key={item.id}>{item.title} · {item.sentCount}</p>)}
      </div>
    );
  }

  if (section === "dataops") {
    return (
      <div className="card">
        <h2>Platform data ops</h2>
        <button className="btn" onClick={() => void run(async () => { await api("/api/admin/data-ops/backup", { method: "POST", body: JSON.stringify({ label: "Owner restore point" }) }); })}>Create restore point</button>
        <button className="btn secondary" onClick={() => void run(async () => { await api("/api/admin/data-ops/run-due", { method: "POST" }); })}>Run due jobs</button>
        {(data.backups || []).map((item: any) => <p key={item.id}>{item.label} · {item.sizeBytes} bytes</p>)}
        {(data.scheduled || []).map((item: any) => <p key={item.id}>{item.kind} · {item.status} · {item.runAt}</p>)}
      </div>
    );
  }

  if (section === "sla") {
    return (
      <div className="card">
        <h2>Quality and SLAs</h2>
        {(data.reports || []).map((item: any) => <p key={item.id}>Report {item.id} · {item.ageHours}h {item.overdue ? "overdue" : ""}</p>)}
        {(data.moderators || []).map((item: any) => <p key={item.actorId}>{item.name}: {item.actions} actions</p>)}
      </div>
    );
  }

  if (section === "feedback") {
    return (
      <div className="card">
        <h2>Feedback and changelog</h2>
        <input placeholder="Release title" value={form.title || ""} onChange={(e) => setForm({ ...form, title: e.target.value })} />
        <textarea placeholder="Release notes" value={form.body || ""} onChange={(e) => setForm({ ...form, body: e.target.value })} />
        <button className="btn" onClick={() => void run(async () => { await api("/api/admin/feedback/changelog", { method: "POST", body: JSON.stringify({ title: form.title, body: form.body, published: true }) }); })}>Publish notes</button>
        {(data.feedback || []).map((item: any) => <p key={item.id}>{item.kind}: {item.body}</p>)}
        {(data.surveys || []).map((item: any) => <p key={item.id}>NPS {item.score}: {item.comment}</p>)}
        {(data.changelog || []).map((item: any) => <p key={item.id}>{item.title}</p>)}
      </div>
    );
  }

  if (section === "integrations") {
    return (
      <div className="card">
        <h2>Integrations status</h2>
        <p>Stripe configured: {String(data.stripe?.configured)}</p>
        <p>Email provider: {data.email?.provider} · configured {String(data.email?.configured)}</p>
        <p>Storage: {data.storage?.mode}</p>
        <p>Checkr configured: {String(data.checkr?.configured)}</p>
        <p className="muted">Secret values are never shown.</p>
      </div>
    );
  }

  return null;
}
