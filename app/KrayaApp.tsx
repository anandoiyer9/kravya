"use client";

import { useCallback, useEffect, useState } from "react";
import Image from "next/image";
import { DEFAULT_INTENT, money } from "@/lib/contracts";

type Runtime = {
  database: string;
  openai: string;
  stripe: string;
  stripeWebhook: string;
  agenticCommerce: string;
  model: string;
};

type Item = {
  id: string;
  name: string;
  category: string;
  merchantId: string;
  merchantName: string;
  sku: string;
  color: string;
  colorHex: string;
  priceCents: number;
  quantity: number;
  deliveryDays: number;
  catalogVersion: string;
  snapshotHash: string;
  rationale: string;
};

type MissionView = {
  mission: { id: string; title: string; status: string; intentText: string; providerMode: string; createdAt: string };
  mandate: { structured: { budgetCents: number; deliveryDeadline: string; preferredColors: string[]; prohibitedTerms: string[]; deskMaxWidthInches: number } } | null;
  basket: null | {
    id: string;
    totalCents: number;
    subtotalCents: number;
    shippingCents: number;
    taxCents: number;
    basketHash: string;
    items: Item[];
    policy: { decision: string; findings: Array<{ code: string; status: string; message: string; evidenceRefs: string[] }> };
  };
  tasks: Array<{ id: string; agentKey: string; kind: string; status: string; inputManifestHash: string; outputManifestHash?: string; outputRef?: string; createdAt: string }>;
  handoffs: Array<{ id: string; fromAgent: string; toAgent: string; messageType: string; purpose: string; classification: string; payloadHash: string; createdAt: string }>;
  offers: Array<{ id: string; merchantId: string; catalogVersion: string; snapshotHash: string }>;
  approvals: Array<{ id: string; amountCents: number; expiresAt: string; approvalHash: string; sellerScope: string[] }>;
  checkouts: Array<{ id: string; status: string; checkoutUrl?: string }>;
  evidence: Array<{ id: string; kind: string; classification: string; contentHash: string; contentRef: string; createdAt: string }>;
  audit: Array<{ id: number; sequence: number; actorType: string; actorId: string; action: string; eventHash: string; previousHash?: string; createdAt: string }>;
  incidents: Array<{ id: string; kind: string; summary: string; findings: Record<string, unknown>; createdAt: string }>;
  agents: Array<{ key: string; displayName: string; purpose: string; authority: string }>;
  auditVerification: { verified: boolean; eventCount: number; headHash: string | null; failures: string[] };
};

type Tab = "shop" | "network" | "evidence" | "incidents";

const short = (value?: string | null, size = 9) => value ? `${value.slice(0, size)}…${value.slice(-5)}` : "—";
const titleCase = (value: string) => value.replaceAll("_", " ").replace(/\b\w/g, (c) => c.toUpperCase());

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, init);
  const body = await response.json() as T & { error?: { message?: string } };
  if (!response.ok) throw new Error(body.error?.message ?? `Request failed (${response.status})`);
  return body;
}

function Seal({ ok = true }: { ok?: boolean }) {
  return <span className={`seal ${ok ? "seal-ok" : "seal-warn"}`}>{ok ? "✓" : "!"}</span>;
}

function StatePill({ value }: { value: string }) {
  const good = ["completed", "approved", "paid", "eligible", "ready", "configured", "verified"].includes(value);
  const warning = ["waiting_for_human", "awaiting_approval", "not_configured", "not_enabled", "warn"].includes(value);
  return <span className={`state-pill ${good ? "is-good" : warning ? "is-warn" : ""}`}><i />{titleCase(value)}</span>;
}

export function KrayaApp() {
  const [runtime, setRuntime] = useState<Runtime | null>(null);
  const [mission, setMission] = useState<MissionView | null>(null);
  const [intent, setIntent] = useState(DEFAULT_INTENT);
  const [tab, setTab] = useState<Tab>("shop");
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [showIntent, setShowIntent] = useState(false);

  const loadMission = useCallback(async (missionId: string) => {
    const view = await requestJson<MissionView>(`/api/missions/${missionId}`);
    setMission(view);
  }, []);

  useEffect(() => {
    void (async () => {
      try {
        const status = await requestJson<Runtime>("/api/preflight");
        setRuntime(status);
        const queryMission = new URLSearchParams(window.location.search).get("mission");
        if (queryMission) await loadMission(queryMission);
      } catch (error) {
        setNotice(error instanceof Error ? error.message : "Kraya could not initialize.");
      }
    })();
  }, [loadMission]);

  const act = async (name: string, operation: () => Promise<MissionView>) => {
    setBusy(name);
    setNotice(null);
    try {
      const result = await operation();
      setMission(result);
      return result;
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "The operation could not be completed.");
      return null;
    } finally {
      setBusy(null);
    }
  };

  const begin = async () => {
    setBusy("begin");
    setNotice(null);
    try {
      const created = await requestJson<MissionView>("/api/missions", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ intent, template: intent === DEFAULT_INTENT ? "home-office" : undefined }),
      });
      setMission(created);
      history.replaceState({}, "", `?mission=${created.mission.id}`);
      const completed = await requestJson<MissionView>(`/api/missions/${created.mission.id}/run`, { method: "POST" });
      setMission(completed);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "The mission could not be started.");
    } finally {
      setBusy(null);
    }
  };

  const approve = () => mission && act("approve", () => requestJson(`/api/missions/${mission.mission.id}/approve`, { method: "POST" }));
  const checkout = async () => {
    if (!mission) return;
    setBusy("checkout");
    setNotice(null);
    try {
      const session = await requestJson<{ checkoutUrl?: string }>(`/api/missions/${mission.mission.id}/checkout`, { method: "POST" });
      if (session.checkoutUrl) window.location.assign(session.checkoutUrl);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Checkout is unavailable.");
    } finally { setBusy(null); }
  };
  const investigate = (kind: string) => mission && act(kind, () => requestJson(`/api/missions/${mission.mission.id}/incidents`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ kind }),
  }));

  const activeAgents = mission?.tasks.filter((task) => task.status === "running").length ?? 0;
  const completeAgents = mission?.tasks.filter((task) => task.status === "completed").length ?? 0;
  const viewTitle = mission?.mission.title ?? "Purchase with a memory";

  return (
    <main className="app-shell">
      <header className="topbar">
        <button className="wordmark" onClick={() => { setMission(null); setTab("shop"); }} aria-label="Kraya home">
          <span className="wordmark-glyph">क</span><span>KRAYA</span><small>accountable commerce</small>
        </button>
        <nav className="nav-tabs" aria-label="Workspace views">
          {(["shop", "network", "evidence", "incidents"] as Tab[]).map((item) => (
            <button key={item} className={tab === item ? "active" : ""} onClick={() => setTab(item)} disabled={!mission && item !== "shop"}>
              {item === "network" ? "Agent network" : titleCase(item)}
              {mission && item === "evidence" && <em>{mission.audit.length}</em>}
            </button>
          ))}
        </nav>
        <div className="runtime-compact">
          <span><i className={runtime?.database === "ready" ? "online" : ""} />D1</span>
          <span><i className={runtime?.stripe === "configured" ? "online" : "standby"} />Stripe</span>
          <button className="avatar" aria-label="Synthetic customer profile">MT</button>
        </div>
      </header>

      {notice && <div className="notice"><span>{notice}</span><button onClick={() => setNotice(null)}>Dismiss</button></div>}

      {!mission ? (
        <Landing intent={intent} setIntent={setIntent} begin={begin} busy={busy} runtime={runtime} />
      ) : (
        <>
          <section className="mission-ribbon">
            <div><span className="eyebrow">Live purchase mission</span><h1>{viewTitle}</h1></div>
            <div className="mission-metrics">
              <span><b>{completeAgents}</b> agents complete</span>
              <span><b>{activeAgents}</b> running</span>
              <span><b>{mission.handoffs.length}</b> handoffs</span>
              <StatePill value={mission.mission.status} />
            </div>
          </section>
          <section className="workbench">
            <aside className="mission-sidebar">
              <div className="sidebar-section">
                <span className="eyebrow">Purchase brief</span>
                <button className="intent-toggle" onClick={() => setShowIntent(!showIntent)}>{showIntent ? "Hide full mandate" : "Read full mandate"}<span>↗</span></button>
                {showIntent && <p className="intent-copy">“{mission.mission.intentText}”</p>}
              </div>
              <div className="sidebar-section">
                <span className="eyebrow">Hard constraints</span>
                <ul className="constraint-list">
                  <li><Seal /> All-in budget <b>{money(mission.mandate?.structured.budgetCents ?? 0)}</b></li>
                  <li><Seal /> Desk width ≤ <b>{mission.mandate?.structured.deskMaxWidthInches}&quot;</b></li>
                  <li><Seal /> No subscriptions</li>
                  <li><Seal /> Delivery by <b>{new Date(mission.mandate?.structured.deliveryDeadline ?? "").toLocaleDateString("en-US", { month: "short", day: "numeric" })}</b></li>
                </ul>
              </div>
              <div className="sidebar-section assurance-card">
                <div className="assurance-head"><Seal ok={mission.auditVerification.verified} /><div><b>Evidence chain</b><span>{mission.auditVerification.verified ? "Verified end to end" : "Verification failed"}</span></div></div>
                <code>{short(mission.auditVerification.headHash, 15)}</code>
              </div>
              <button className="secondary-button new-mission" onClick={() => { setMission(null); history.replaceState({}, "", "/"); }}>Start another mission</button>
            </aside>

            <div className="main-panel">
              {tab === "shop" && <ShopView mission={mission} busy={busy} approve={approve} checkout={checkout} />}
              {tab === "network" && <NetworkView mission={mission} />}
              {tab === "evidence" && <EvidenceView mission={mission} />}
              {tab === "incidents" && <IncidentView mission={mission} busy={busy} investigate={investigate} />}
            </div>
          </section>
        </>
      )}
    </main>
  );
}

function Landing({ intent, setIntent, begin, busy, runtime }: { intent: string; setIntent: (value: string) => void; begin: () => void; busy: string | null; runtime: Runtime | null }) {
  return <div className="landing">
    <section className="hero">
      <div className="hero-copy">
        <span className="eyebrow saffron">Agentic commerce, with receipts</span>
        <h1>Delegate the search.<br /><i>Keep the authority.</i></h1>
        <p>Kraya assembles complex purchases across merchants while preserving the exact instructions, offers, handoffs, approvals, and provider events behind every decision.</p>
        <div className="trust-line"><span><Seal /> Bounded agents</span><span><Seal /> Exact approval</span><span><Seal /> Verifiable lineage</span></div>
      </div>
      <div className="hero-image"><Image src="/kraya-office.png" alt="Warm walnut home office with ergonomic chair and terracotta rug" fill priority sizes="(max-width: 760px) 100vw, 55vw" /><span className="image-note">The home office mission · 2 merchants · 9 agents</span></div>
    </section>
    <section className="mandate-composer">
      <div className="composer-heading"><div><span className="eyebrow">Begin a purchase mission</span><h2>What should Kraya assemble?</h2></div><span className="provider-note">{runtime?.openai === "configured" ? runtime.model : "Curated scenario available · OpenAI optional"}</span></div>
      <textarea value={intent} onChange={(event) => setIntent(event.target.value)} aria-label="Purchase mandate" />
      <div className="composer-footer">
        <div className="scope-chips"><button onClick={() => setIntent(DEFAULT_INTENT)}>Home office</button><span>Budget-aware</span><span>Multi-merchant</span><span>Human approval</span></div>
        <button className="primary-button" onClick={begin} disabled={Boolean(busy)}>{busy === "begin" ? <><i className="spinner" />Agents are working</> : <>Assemble my options <span>→</span></>}</button>
      </div>
    </section>
    <section className="landing-proof">
      <div><b>01</b><span>Interpret</span><p>Natural language becomes a typed, versioned mandate.</p></div>
      <div><b>02</b><span>Coordinate</span><p>Specialists exchange purpose-bound, hash-committed handoffs.</p></div>
      <div><b>03</b><span>Authorize</span><p>Payment authority binds to one basket, amount, and seller set.</p></div>
      <div><b>04</b><span>Reconstruct</span><p>An investigator can replay what happened without agent memory.</p></div>
    </section>
  </div>;
}

function ShopView({ mission, busy, approve, checkout }: { mission: MissionView; busy: string | null; approve: () => void; checkout: () => void }) {
  const basket = mission.basket;
  if (!basket) return <EmptyPanel title="The mandate is ready" copy="Run the specialist network to request offers and assemble a compatible basket." />;
  const approved = mission.approvals[0];
  const warning = basket.policy.findings.find((finding) => finding.status === "warn");
  return <div className="shop-view">
    <div className="section-heading"><div><span className="eyebrow">Recommended basket · version 1</span><h2>One room, two merchants</h2></div><div className="budget-lock"><span>{money(basket.totalCents)}</span><small>of {money(mission.mandate?.structured.budgetCents ?? 0)} authorized</small></div></div>
    <div className="product-grid">
      {basket.items.map((item, index) => <article className="product-card" key={item.id}>
        <div className={`product-art art-${item.category}`}><span className="merchant-index">0{index + 1}</span><i style={{ background: item.colorHex }} /><b>{item.category === "desk" ? "DESK" : item.category === "chair" ? "CHAIR" : item.category === "rug" ? "RUG" : "LIGHT"}</b></div>
        <div className="product-body"><span className="merchant-name">{item.merchantName}</span><h3>{item.name}</h3><p>{item.rationale}</p><div className="product-attributes"><span><i style={{ background: item.colorHex }} />{item.color}</span><span>{item.deliveryDays} day delivery</span></div><div className="product-price"><b>{money(item.priceCents)}</b><code>{item.sku}</code></div></div>
      </article>)}
    </div>
    <div className="approval-layout">
      <div className="policy-panel">
        <div className="panel-title"><div><span className="eyebrow">Deterministic policy</span><h3>{basket.policy.findings.filter((f) => f.status === "pass").length} controls passed</h3></div><Seal /></div>
        <div className="finding-grid">{basket.policy.findings.map((finding) => <div key={finding.code} className={`finding ${finding.status}`}><Seal ok={finding.status !== "fail"} /><div><b>{titleCase(finding.code)}</b><span>{finding.message}</span></div></div>)}</div>
      </div>
      <div className="approval-panel">
        <span className="eyebrow">Customer authority</span>
        <h3>{approved ? "This basket is approved" : "Approve this exact basket"}</h3>
        {warning && <div className="material-warning"><span className="swatch" style={{ background: basket.items.find((item) => item.category === "rug")?.colorHex }} /><p><b>Color wording retained</b>{warning.message}</p></div>}
        <dl><div><dt>Items</dt><dd>{money(basket.subtotalCents)}</dd></div><div><dt>Delivery</dt><dd>{money(basket.shippingCents)}</dd></div><div><dt>Estimated tax</dt><dd>{money(basket.taxCents)}</dd></div><div className="total"><dt>Authorized total</dt><dd>{money(basket.totalCents)}</dd></div></dl>
        <code className="hash-line">basket {short(basket.basketHash, 18)}</code>
        {!approved ? <button className="primary-button wide" disabled={Boolean(busy) || basket.policy.decision !== "eligible"} onClick={approve}>{busy === "approve" ? "Recording approval…" : "Approve exact basket"}</button> : <><div className="approval-record"><Seal /><span><b>Authority recorded</b><small>Expires {new Date(approved.expiresAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</small></span></div><button className="primary-button wide" disabled={Boolean(busy)} onClick={checkout}>{busy === "checkout" ? "Contacting Stripe…" : "Continue to secure checkout →"}</button></>}
      </div>
    </div>
  </div>;
}

function NetworkView({ mission }: { mission: MissionView }) {
  const agentMap = new Map(mission.agents.map((agent) => [agent.key, agent]));
  return <div className="network-view">
    <div className="section-heading"><div><span className="eyebrow">Execution graph</span><h2>Specialists, not a monolith</h2></div><p>Every node has a versioned contract and limited authority. Handoffs carry commitments, not hidden memory.</p></div>
    <div className="network-grid">{mission.tasks.map((task, index) => {
      const agent = agentMap.get(task.agentKey);
      return <article className="agent-card" key={task.id}>
        <div className="agent-order">{String(index + 1).padStart(2, "0")}</div><div className="agent-main"><div><h3>{agent?.displayName ?? task.agentKey}</h3><StatePill value={task.status} /></div><p>{agent?.purpose}</p><div className="agent-contract"><span>Authority</span><b>{titleCase(agent?.authority ?? "bounded")}</b></div><code>in {short(task.inputManifestHash)} · out {short(task.outputManifestHash)}</code></div>
      </article>;
    })}</div>
    <div className="handoff-panel"><div className="panel-title"><div><span className="eyebrow">Inter-agent messages</span><h3>{mission.handoffs.length} recorded handoffs</h3></div><span className="schema-chip">kraya.agent-handoff.v1</span></div>
      <div className="handoff-list">{mission.handoffs.map((handoff) => <div className="handoff-row" key={handoff.id}><span className={`classification ${handoff.classification}`}>{handoff.classification}</span><div><b>{handoff.fromAgent.split("@")[0]}</b><span>→</span><b>{handoff.toAgent.split("@")[0]}</b><p>{titleCase(handoff.messageType)} · {handoff.purpose.replaceAll("_", " ")}</p></div><code>{short(handoff.payloadHash, 13)}</code></div>)}</div>
    </div>
  </div>;
}

function EvidenceView({ mission }: { mission: MissionView }) {
  return <div className="evidence-view">
    <div className="section-heading"><div><span className="eyebrow">Evidence workbench</span><h2>The purchase can explain itself</h2></div><div className="verified-badge"><Seal ok={mission.auditVerification.verified} /><span><b>Chain verified</b><small>{mission.auditVerification.eventCount} linked events</small></span></div></div>
    <div className="evidence-summary"><div><span>Mandate version</span><b>1</b><code>{short(mission.mandate?.structured.deliveryDeadline)}</code></div><div><span>Offer snapshots</span><b>{mission.offers.length}</b><code>{new Set(mission.offers.map((offer) => offer.catalogVersion)).size} catalogs</code></div><div><span>Evidence objects</span><b>{mission.evidence.length}</b><code>R2 + SHA-256</code></div><div><span>Audit head</span><b>#{mission.auditVerification.eventCount}</b><code>{short(mission.auditVerification.headHash)}</code></div></div>
    <div className="evidence-columns">
      <div className="timeline-panel"><div className="panel-title"><div><span className="eyebrow">Immutable event timeline</span><h3>From intent to authority</h3></div></div><div className="timeline">{mission.audit.map((event) => <div className="event-row" key={event.id}><div className="event-seq">{event.sequence}</div><div><span>{event.actorType} · {event.actorId}</span><b>{titleCase(event.action.replaceAll(".", "_"))}</b><code>{short(event.eventHash, 13)}</code></div></div>)}</div></div>
      <div className="object-panel"><div className="panel-title"><div><span className="eyebrow">Frozen objects</span><h3>Evidence inventory</h3></div></div>{mission.evidence.map((item) => <div className="object-row" key={item.id}><div className="file-icon">◇</div><div><b>{titleCase(item.kind)}</b><span>{item.classification} · {new Date(item.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span><code>{short(item.contentHash, 14)}</code></div></div>)}</div>
    </div>
  </div>;
}

function IncidentView({ mission, busy, investigate }: { mission: MissionView; busy: string | null; investigate: (kind: string) => void }) {
  const scenarios = [
    ["color_handoff_ambiguity", "The color that changed in transit", "Trace whether orange-red became red-orange during an agent handoff."],
    ["modified_catalog_copy", "The catalog copy that moved", "Compare a challenged product attribute with the committed merchant snapshot."],
    ["payment_scope_mismatch", "The amount that exceeded authority", "Challenge checkout with an amount above the customer-approved ceiling."],
  ];
  return <div className="incident-view"><div className="section-heading"><div><span className="eyebrow">Incident lab</span><h2>When something goes wrong, ask the record</h2></div><p>Challenges are non-mutating. The investigator reads frozen evidence and reports what can—and cannot—be established.</p></div>
    <div className="scenario-grid">{scenarios.map(([kind, title, copy], index) => <article className="scenario-card" key={kind}><span className="scenario-no">Case 0{index + 1}</span><h3>{title}</h3><p>{copy}</p><button onClick={() => investigate(kind)} disabled={Boolean(busy) || (kind === "payment_scope_mismatch" && mission.approvals.length === 0)}>{busy === kind ? "Reconstructing…" : "Run reconstruction →"}</button></article>)}</div>
    {mission.incidents.length > 0 && <div className="findings-panel"><div className="panel-title"><div><span className="eyebrow">Investigator findings</span><h3>{mission.incidents.length} reconstruction{mission.incidents.length === 1 ? "" : "s"}</h3></div></div>{mission.incidents.map((incident) => <article className="incident-result" key={incident.id}><div><Seal /><span><b>{titleCase(incident.kind)}</b><small>{new Date(incident.createdAt).toLocaleString()}</small></span></div><p>{incident.summary}</p><pre>{JSON.stringify(incident.findings, null, 2)}</pre></article>)}</div>}
  </div>;
}

function EmptyPanel({ title, copy }: { title: string; copy: string }) {
  return <div className="empty-panel"><span>◇</span><h2>{title}</h2><p>{copy}</p></div>;
}
