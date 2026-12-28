import { useEffect, useState } from "react";
import { api } from "../lib/api";

export function AdminOperatorPanels({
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
      if (section === "staff") setData(await api("/api/admin/staff"));
      if (section === "support") {
        const tickets = await api<Record<string, unknown>>("/api/admin/tickets");
        const canned = await api<Record<string, unknown>>("/api/admin/canned");
        setData({ ...tickets, ...canned });
      }
      if (section === "appeals") setData(await api("/api/admin/appeals?status=open"));
      if (section === "broadcast") setData(await api("/api/admin/broadcasts"));
      if (section === "reviews") setData(await api("/api/admin/reviews"));
      if (section === "fraud") setData(await api("/api/admin/fraud"));
      if (section === "automod") setData(await api("/api/admin/automod"));
      if (section === "catalog") setData(await api("/api/admin/catalog"));
      if (section === "cms") {
        const cms = await api<Record<string, unknown>>("/api/admin/cms");
        const templates = await api<Record<string, unknown>>("/api/admin/email-templates");
        setData({ ...cms, ...templates });
      }
      if (section === "promos") setData(await api("/api/admin/promos"));
      if (section === "analytics") setData(await api("/api/admin/analytics"));
      if (section === "health") setData(await api("/api/admin/health"));
      if (section === "privacy") setData(await api("/api/admin/privacy"));
      if (section === "alerts") setData(await api("/api/admin/alerts"));
      if (section === "verification") setData(await api("/api/admin/verifications"));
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

  if (section === "staff") {
    return (
      <div className="stack">
        <div className="card">
          <h2>Staff and roles</h2>
          <form className="filters" onSubmit={(event) => { event.preventDefault(); void run(async () => { await api("/api/admin/staff/invite", { method: "POST", body: JSON.stringify({ email: form.email, role: form.role || "moderator" }) }); onNotice("Invite sent."); }); }}>
            <input placeholder="Staff email" value={form.email || ""} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            <select value={form.role || "moderator"} onChange={(e) => setForm({ ...form, role: e.target.value })}>
              {["admin", "moderator", "support", "finance", "readonly"].map((role) => <option key={role} value={role}>{role}</option>)}
            </select>
            <button className="btn" type="submit">Invite staff</button>
          </form>
          {(data.staff || []).map((person: any) => (
            <div key={person.id} className="spread admin-row">
              <span>{person.name} · {person.email} · {person.role} · 2FA {person.totpEnabled ? "on" : "off"}</span>
              <button className="btn danger" onClick={() => void run(async () => { await api(`/api/admin/staff/${person.id}`, { method: "DELETE" }); })}>Revoke</button>
            </div>
          ))}
        </div>
        <div className="card">
          <h3>Admin 2FA and sessions</h3>
          <button className="btn secondary" onClick={() => void run(async () => { const setup = await api<any>("/api/admin/staff/2fa/setup", { method: "POST" }); setForm({ ...form, secret: setup.secret, uri: setup.uri }); onNotice("Scan the secret in your authenticator, then confirm."); })}>Start 2FA setup</button>
          {form.secret ? <p>Secret: {form.secret}</p> : null}
          <input placeholder="6-digit code" value={form.code || ""} onChange={(e) => setForm({ ...form, code: e.target.value })} />
          <button className="btn" onClick={() => void run(async () => { await api("/api/admin/staff/2fa/confirm", { method: "POST", body: JSON.stringify({ code: form.code }) }); onNotice("2FA enabled."); })}>Confirm 2FA</button>
          <Sessions />
        </div>
      </div>
    );
  }

  if (section === "support") {
    return (
      <div className="card">
        <h2>Support inbox</h2>
        <form className="filters" onSubmit={(event) => { event.preventDefault(); void run(async () => { await api("/api/admin/canned", { method: "POST", body: JSON.stringify({ title: form.cannedTitle, body: form.cannedBody }) }); }); }}>
          <input placeholder="Canned title" value={form.cannedTitle || ""} onChange={(e) => setForm({ ...form, cannedTitle: e.target.value })} />
          <input placeholder="Canned body" value={form.cannedBody || ""} onChange={(e) => setForm({ ...form, cannedBody: e.target.value })} />
          <button className="btn secondary" type="submit">Save canned response</button>
        </form>
        {(data.responses || []).map((item: any) => <p key={item.id}><strong>{item.title}:</strong> {item.body}</p>)}
        {(data.tickets || []).length === 0 ? <p className="muted">No support tickets yet.</p> : null}
        {(data.tickets || []).map((ticket: any) => (
          <div key={ticket.id} className="card">
            <strong>{ticket.subject}</strong> · {ticket.status} · {ticket.email}
            {(ticket.messages || []).map((message: any) => <p key={message.id}>{message.fromStaff ? "Staff" : "User"}: {message.body}</p>)}
            <textarea value={form[`reply-${ticket.id}`] || ""} onChange={(e) => setForm({ ...form, [`reply-${ticket.id}`]: e.target.value })} />
            <button className="btn" onClick={() => void run(async () => { await api(`/api/admin/tickets/${ticket.id}/reply`, { method: "POST", body: JSON.stringify({ message: form[`reply-${ticket.id}`], status: "resolved" }) }); onNotice("Reply sent."); })}>Reply and resolve</button>
          </div>
        ))}
      </div>
    );
  }

  if (section === "appeals") {
    return (
      <div className="card">
        <h2>Appeals queue</h2>
        {(data.appeals || []).map((appeal: any) => (
          <div key={appeal.id} className="card">
            <p>{appeal.user.name} · {appeal.user.email}</p>
            <p>{appeal.reason}</p>
            <button className="btn" onClick={() => void run(async () => { await api(`/api/admin/appeals/${appeal.id}/decide`, { method: "POST", body: JSON.stringify({ decision: "reverse", note: "Appeal accepted after review" }) }); })}>Reverse restriction</button>
            <button className="btn secondary" onClick={() => void run(async () => { await api(`/api/admin/appeals/${appeal.id}/decide`, { method: "POST", body: JSON.stringify({ decision: "uphold", note: "Restriction upheld after review" }) }); })}>Uphold</button>
          </div>
        ))}
      </div>
    );
  }

  if (section === "broadcast") {
    return (
      <div className="card">
        <h2>Message members</h2>
        <select value={form.audience || "all_users"} onChange={(e) => setForm({ ...form, audience: e.target.value })}>
          <option value="all_users">Everyone</option>
          <option value="active_members">Active members</option>
          <option value="one">One user</option>
        </select>
        {form.audience === "one" ? <input placeholder="User id" value={form.userId || ""} onChange={(e) => setForm({ ...form, userId: e.target.value })} /> : null}
        <input placeholder="Subject" value={form.subject || ""} onChange={(e) => setForm({ ...form, subject: e.target.value })} />
        <textarea placeholder="Message" value={form.message || ""} onChange={(e) => setForm({ ...form, message: e.target.value })} />
        <button className="btn secondary" onClick={() => void run(async () => { if ((form.audience || "all_users") === "one" && !form.userId?.trim()) throw new Error("Enter a user id"); const preview = await api<any>("/api/admin/notify", { method: "POST", body: JSON.stringify({ ...form, audience: form.audience || "all_users", dryRun: true }) }); onNotice(`Preview: ${preview.recipientCount} recipients`); })}>Preview</button>
        <button className="btn" onClick={() => void run(async () => { if ((form.audience || "all_users") === "one" && !form.userId?.trim()) throw new Error("Enter a user id"); if (!window.confirm("Send this message now?")) return; await api("/api/admin/notify", { method: "POST", body: JSON.stringify({ audience: form.audience || "all_users", userId: form.userId, subject: form.subject, message: form.message, dryRun: false }) }); onNotice("Message sent."); })}>Send</button>
        <h3>History</h3>
        {(data.broadcasts || []).map((item: any) => <p key={item.id}>{item.subject} · {item.audience} · {item.sentCount}/{item.recipientCount}</p>)}
      </div>
    );
  }

  if (section === "reviews") {
    return (
      <div className="card">
        <h2>Reviews and ratings</h2>
        {(data.reviews || []).map((review: any) => (
          <div key={review.id} className="card">
            <p>{review.rating}★ · {review.reviewerName} → {review.revieweeName} · {review.jobTitle}</p>
            <p>{review.comment}</p>
            {review.ownerReply ? <p className="muted">Owner reply: {review.ownerReply}</p> : null}
            <button className="btn secondary" onClick={() => void run(async () => { await api(`/api/admin/reviews/${review.id}/hide`, { method: "POST", body: JSON.stringify({ hidden: !review.hidden, reason: "Owner moderation" }) }); })}>{review.hidden ? "Unhide" : "Hide"}</button>
            <button className="btn" onClick={() => void run(async () => { await api(`/api/admin/reviews/${review.id}/reply`, { method: "POST", body: JSON.stringify({ reply: form[`review-${review.id}`] || "Thank you for the feedback." }) }); })}>Respond</button>
            <button className="btn danger" onClick={() => void run(async () => { await api(`/api/admin/moderation/reviews/${review.id}`, { method: "DELETE" }); })}>Remove</button>
          </div>
        ))}
      </div>
    );
  }

  if (section === "fraud") {
    return (
      <div className="card">
        <h2>Fraud and risk</h2>
        <form className="filters" onSubmit={(event) => { event.preventDefault(); void run(async () => { await api("/api/admin/fraud/blocklist", { method: "POST", body: JSON.stringify({ kind: form.kind || "ip", value: form.value, reason: form.reason }) }); }); }}>
          <select value={form.kind || "ip"} onChange={(e) => setForm({ ...form, kind: e.target.value })}>
            <option value="ip">IP</option>
            <option value="email">Email</option>
            <option value="email_domain">Email domain</option>
            <option value="device">Device</option>
          </select>
          <input placeholder="Value" value={form.value || ""} onChange={(e) => setForm({ ...form, value: e.target.value })} />
          <input placeholder="Reason" value={form.reason || ""} onChange={(e) => setForm({ ...form, reason: e.target.value })} />
          <button className="btn" type="submit">Add block</button>
        </form>
        {(data.signals || []).map((signal: any) => <p key={signal.id}>{signal.kind} · {signal.severity} · {signal.detail} <button className="btn secondary" onClick={() => void run(async () => { await api(`/api/admin/fraud/signals/${signal.id}/resolve`, { method: "POST" }); })}>Resolve</button></p>)}
        {(data.blocklist || []).map((entry: any) => <p key={entry.id}>{entry.kind}: {entry.value} <button className="btn danger" onClick={() => void run(async () => { await api(`/api/admin/fraud/blocklist/${entry.id}`, { method: "DELETE" }); })}>Remove</button></p>)}
        <h3>Watchlist</h3>
        {(data.watchlist || []).map((user: any) => <p key={user.id}>{user.name} · {user.email}</p>)}
      </div>
    );
  }

  if (section === "automod") {
    return (
      <div className="card">
        <h2>Auto-moderation rules</h2>
        <form className="filters" onSubmit={(event) => { event.preventDefault(); void run(async () => { await api("/api/admin/automod", { method: "POST", body: JSON.stringify({ kind: "phrase", pattern: form.pattern, action: form.action || "flag" }) }); }); }}>
          <input placeholder="Banned word or phrase" value={form.pattern || ""} onChange={(e) => setForm({ ...form, pattern: e.target.value })} />
          <select value={form.action || "flag"} onChange={(e) => setForm({ ...form, action: e.target.value })}>
            <option value="flag">Flag</option>
            <option value="block">Block</option>
          </select>
          <button className="btn" type="submit">Add rule</button>
        </form>
        {(data.rules || []).map((rule: any) => <p key={rule.id}>{rule.pattern} · {rule.action} · {rule.active ? "on" : "off"}</p>)}
      </div>
    );
  }

  if (section === "catalog") {
    return (
      <div className="card">
        <h2>Catalog and taxonomy</h2>
        <form className="filters" onSubmit={(event) => { event.preventDefault(); void run(async () => { await api("/api/admin/catalog", { method: "POST", body: JSON.stringify({ kind: form.kind || "marketplace", name: form.name, groupName: form.groupName }) }); }); }}>
          <select value={form.kind || "marketplace"} onChange={(e) => setForm({ ...form, kind: e.target.value })}>
            <option value="marketplace">Marketplace category</option>
            <option value="service">Service type</option>
            <option value="region">Region</option>
          </select>
          <input placeholder="Name" value={form.name || ""} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <button className="btn" type="submit">Add</button>
        </form>
        {(data.jobCategories || []).map((item: any) => <p key={item.id}>Job · {item.name} · {item.active ? "on" : "off"}</p>)}
        {(data.catalog || []).map((item: any) => (
          <p key={item.id}>{item.kind} · {item.name} · {item.active ? "on" : "off"} <button className="btn secondary" onClick={() => void run(async () => { await api(`/api/admin/catalog/${item.id}`, { method: "PATCH", body: JSON.stringify({ active: !item.active }) }); })}>{item.active ? "Disable" : "Enable"}</button></p>
        ))}
      </div>
    );
  }

  if (section === "cms") {
    return (
      <div className="card">
        <h2>Content and legal pages</h2>
        <select value={form.slug || "homepage"} onChange={(e) => setForm({ ...form, slug: e.target.value })}>
          {["homepage", "faq", "terms", "privacy", "guidelines", "safety", "banner"].map((slug) => <option key={slug} value={slug}>{slug}</option>)}
        </select>
        <input placeholder="Title" value={form.title || ""} onChange={(e) => setForm({ ...form, title: e.target.value })} />
        <textarea rows={8} placeholder="Body" value={form.body || ""} onChange={(e) => setForm({ ...form, body: e.target.value })} />
        <button className="btn" onClick={() => void run(async () => { await api(`/api/admin/cms/${form.slug || "homepage"}`, { method: "PUT", body: JSON.stringify({ title: form.title || form.slug || "homepage", body: form.body }) }); onNotice("Page saved with version history."); })}>Save page</button>
        {(data.documents || []).map((doc: any) => <p key={doc.id}>{doc.slug} · v{doc.version} · {doc.title}</p>)}
        <h3>Email templates</h3>
        <input placeholder="Template slug" value={form.templateSlug || ""} onChange={(e) => setForm({ ...form, templateSlug: e.target.value })} />
        <input placeholder="Subject" value={form.templateSubject || ""} onChange={(e) => setForm({ ...form, templateSubject: e.target.value })} />
        <textarea placeholder="Template body" value={form.templateBody || ""} onChange={(e) => setForm({ ...form, templateBody: e.target.value })} />
        <button className="btn secondary" onClick={() => void run(async () => { await api(`/api/admin/email-templates/${form.templateSlug}`, { method: "PUT", body: JSON.stringify({ subject: form.templateSubject, body: form.templateBody }) }); })}>Save template</button>
      </div>
    );
  }

  if (section === "promos") {
    return (
      <div className="card">
        <h2>Promotions and membership ops</h2>
        <p>Active members {data.membership?.active} · canceled {data.membership?.canceled}</p>
        <form className="filters" onSubmit={(event) => { event.preventDefault(); void run(async () => { await api("/api/admin/promos", { method: "POST", body: JSON.stringify({ code: form.code, kind: form.kind || "comp", percentOff: Number(form.percentOff || 0) }) }); }); }}>
          <input placeholder="Code" value={form.code || ""} onChange={(e) => setForm({ ...form, code: e.target.value })} />
          <select value={form.kind || "comp"} onChange={(e) => setForm({ ...form, kind: e.target.value })}>
            <option value="comp">Comp membership</option>
            <option value="percent">Percent off</option>
          </select>
          <button className="btn" type="submit">Create promo</button>
        </form>
        {(data.promos || []).map((promo: any) => <p key={promo.id}>{promo.code} · {promo.kind} · {promo.redeemedCount} used</p>)}
      </div>
    );
  }

  if (section === "analytics") {
    return (
      <div className="card">
        <h2>Analytics</h2>
        <div className="stat-grid">
          <div className="stat-card"><span className="muted">Signups 30d</span><strong>{data.signups30d}</strong></div>
          <div className="stat-card"><span className="muted">DAU</span><strong>{data.dau}</strong></div>
          <div className="stat-card"><span className="muted">MAU</span><strong>{data.mau}</strong></div>
          <div className="stat-card"><span className="muted">MRR</span><strong>${Number(data.mrr || 0).toFixed(2)}</strong></div>
          <div className="stat-card"><span className="muted">GMV</span><strong>${Number(data.gmv || 0).toFixed(2)}</strong></div>
          <div className="stat-card"><span className="muted">Churn 30d</span><strong>{data.membershipChurn30d}</strong></div>
        </div>
        <p>Funnel: {data.funnel?.signups} signups → {data.funnel?.firstPost} first posts → {data.funnel?.firstTransaction} first transactions</p>
        {(data.geography || []).map((row: any) => <p key={row.country}>{row.country}: {row.count}</p>)}
        {(data.topCategories || []).map((row: any) => <p key={row.category}>{row.category}: {row.count}</p>)}
        <div className="row">
          {["users", "jobs", "services", "listings", "orders", "payments", "reports", "tickets", "appeals", "audit"].map((table) => (
            <button key={table} className="btn secondary" type="button" onClick={() => void run(async () => {
              const token = localStorage.getItem("bunny_token");
              const res = await fetch(`/api/admin/export/${table}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
              if (!res.ok) throw new Error("Could not export that table");
              const blob = await res.blob();
              const url = URL.createObjectURL(blob);
              const link = document.createElement("a");
              link.href = url;
              link.download = `${table}.csv`;
              link.click();
              URL.revokeObjectURL(url);
              onNotice(`Exported ${table}`);
            })}>Export {table}</button>
          ))}
        </div>
      </div>
    );
  }

  if (section === "health") {
    return (
      <div className="card">
        <h2>System health</h2>
        <p>Maintenance {data.maintenanceMode ? "on" : "off"} · min app {data.minAppVersion} · force update {data.forceUpdate ? "on" : "off"}</p>
        <p>D1 pages: {data.d1?.[0]?.page_count ?? "unknown"}</p>
        <button className="btn secondary" onClick={() => void run(async () => { await api("/api/admin/health/settings", { method: "POST", body: JSON.stringify({ maintenanceMode: !data.maintenanceMode }) }); })}>Toggle maintenance</button>
        <input placeholder="Minimum app version" value={form.minAppVersion || data.minAppVersion || ""} onChange={(e) => setForm({ ...form, minAppVersion: e.target.value })} />
        <button className="btn" onClick={() => void run(async () => { await api("/api/admin/health/settings", { method: "POST", body: JSON.stringify({ minAppVersion: form.minAppVersion, forceUpdate: true }) }); })}>Save force-update</button>
        <h3>Recent errors</h3>
        {(data.errors || []).length ? (data.errors || []).map((item: any) => <p key={item.id}>{item.path} · {item.message}</p>) : <p className="muted">No recent errors.</p>}
        <h3>Email log</h3>
        {(data.emails || []).length ? (data.emails || []).map((item: any) => <p key={item.id}>{item.toEmail} · {item.subject} · {item.status}</p>) : <p className="muted">No email deliveries logged yet.</p>}
        <h3>Stripe webhooks</h3>
        {(data.webhooks || []).length ? (data.webhooks || []).map((item: any) => <p key={item.id}>{item.type} · {item.id} <button className="btn secondary" onClick={() => void run(async () => { await api(`/api/admin/health/webhooks/${item.id}/replay`, { method: "POST" }); onNotice("Replay recorded."); })}>Replay</button></p>) : <p className="muted">No stored Stripe webhooks yet.</p>}
      </div>
    );
  }

  if (section === "privacy") {
    return (
      <div className="card">
        <h2>Privacy and compliance</h2>
        {(data.requests || []).map((item: any) => (
          <div key={item.id} className="card">
            <p>{item.kind} · {item.user.email} · {item.status}</p>
            <button className="btn" onClick={() => void run(async () => { await api(`/api/admin/privacy/${item.id}/resolve`, { method: "POST", body: JSON.stringify({ status: "fulfilled" }) }); })}>Fulfill</button>
            <button className="btn secondary" onClick={() => void run(async () => { const exported = await api(`/api/admin/members/${item.user.id}/export`); onNotice(`Exported ${item.user.email}`); console.log(exported); })}>Download data</button>
          </div>
        ))}
      </div>
    );
  }

  if (section === "alerts") {
    return (
      <div className="card">
        <h2>Owner alerts</h2>
        {(data.alerts || []).map((alert: any) => (
          <p key={alert.id}>{alert.title} · {alert.detail} {!alert.readAt ? <button className="btn secondary" onClick={() => void run(async () => { await api(`/api/admin/alerts/${alert.id}/read`, { method: "POST" }); })}>Mark read</button> : null}</p>
        ))}
      </div>
    );
  }

  if (section === "verification") {
    return (
      <div className="card">
        <h2>Verification queue</h2>
        <p className="muted">Open More tools for selfie review, or approve from the existing verification queue.</p>
        {(data.submissions || data.pending || []).map?.((item: any) => <p key={item.id}>{item.user?.name || item.id}</p>)}
      </div>
    );
  }

  return null;
}

function Sessions() {
  const [sessions, setSessions] = useState<any[]>([]);
  useEffect(() => {
    void api<{ sessions: any[] }>("/api/admin/staff/sessions").then((data) => setSessions(data.sessions)).catch(() => undefined);
  }, []);
  return (
    <div>
      {sessions.map((session) => (
        <p key={session.id}>{session.ip} · {session.userAgent} · {session.revokedAt ? "revoked" : "active"} {!session.revokedAt ? <button className="btn secondary" onClick={() => void api(`/api/admin/staff/sessions/${session.id}/revoke`, { method: "POST" })}>Revoke</button> : null}</p>
      ))}
    </div>
  );
}
