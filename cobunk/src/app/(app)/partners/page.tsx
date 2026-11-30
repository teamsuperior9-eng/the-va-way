"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useStore } from "@/lib/store";
import { AGENCY_CALL_LABEL, addAgency, addCaseworker, updateAgency } from "@/lib/ops-fill";
import { PLACEMENT_STEPS } from "@/lib/placement-steps";
import { partnerRecord } from "@/lib/referral-fit";
import type { Agency, AgencyKind, Placement } from "@/lib/types";
import { Icon } from "@/components/Icon";
import { ago, fmtDate, PersonLink, useToast } from "@/components/ui";
import { LinkedInFinder } from "@/components/linkedin/LinkedInFinder";
import { CaseworkerAccess, useCaseworkers } from "@/components/CaseworkerAccess";
import { useAccount } from "@/lib/cloud/auth";
import { AgencyMark, bedsSoon, Drawer, Faces, faceColor, initials, KIND, KIND_ORDER, LIST, LIST_ORDER, PATH, PathDots, pathStep } from "@/components/partners/kit";

type View = { t: "agency"; id: string } | { t: "add" } | { t: "announce" };

export default function PartnersPage() {
  const { state } = useStore();
  const toast = useToast();
  const [view, setView] = useState<View | null>(null);
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<AgencyKind | "all">("all");
  const [step, setStep] = useState<number | null>(null);
  const [q, setQ] = useState("");
  const show = (v: View) => { setView(v); setOpen(true); };
  const close = useCallback(() => setOpen(false), []);
  // Fill the waitlist › Announce the opening links here with ?announce=1 to open the announcement. The address
  // is only known in the browser, so it's read after hydration.
  useEffect(() => {
    if (!new URLSearchParams(window.location.search).get("announce")) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setView({ t: "announce" });
    setOpen(true);
  }, []);

  const agencies = useMemo(() => [...state.agencies].sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) || a.name.localeCompare(b.name)), [state.agencies]);
  const caseworkers = state.people.filter((p) => p.roles.includes("caseworker"));
  const refs = (id: string) => state.placements.filter((p) => p.agencyId === id);
  const counts = Object.fromEntries(agencies.map((a) => [a.id, refs(a.id).length]));
  const beds = bedsSoon(state);
  const referring = agencies.filter((a) => a.call === "partner" || counts[a.id] > 0).length;
  const movedIn = state.placements.filter((p) => p.agencyId && p.status === "moved_in").length;
  const called = agencies.filter((a) => a.call !== "not_called").length;
  const partners = agencies.filter((a) => a.call === "partner").length;
  const notNow = agencies.filter((a) => a.call === "not_now").length;

  const rows = agencies.filter((a) =>
    (kind === "all" || a.kind === kind) &&
    (step === null || (step === -1 ? a.call === "not_now" : pathStep(a.call) === step)) &&
    (!q.trim() || `${a.name} ${a.area ?? ""} ${a.contactRole}`.toLowerCase().includes(q.trim().toLowerCase())));
  const sel = view?.t === "agency" ? state.agencies.find((x) => x.id === view.id) : undefined;

  return (
    <div className="pp">
      <section className="pp-hero">
        <div className="pp-hero-copy">
          <p className="pp-eyebrow">Who sends you members</p>
          <h2>{beds.length} {beds.length === 1 ? "bed opens" : "beds open"} in the next 2 weeks</h2>
          <p className="pp-hero-sub">Tell the {caseworkers.length} {caseworkers.length === 1 ? "caseworker" : "caseworkers"} on your list, and keep calling agencies until they refer people to you.</p>
          <dl className="pp-hero-stats">
            <div><dt>Agencies</dt><dd>{agencies.length}</dd></div>
            <div><dt>Refer people</dt><dd>{referring}</dd></div>
            <div><dt>Caseworkers</dt><dd>{caseworkers.length}</dd></div>
            <div><dt>Moved in</dt><dd>{movedIn}</dd></div>
          </dl>
          <div className="pp-hero-acts">
            <button className="btn gold" onClick={() => show({ t: "announce" })}>Tell caseworkers about the beds</button>
            <Link className="btn pp-glass" href="/partners/calls"><Icon name="phone" size={15} /> Start calling</Link>
          </div>
        </div>
        <Network agencies={agencies} counts={counts} beds={beds.length} onPick={(id) => show({ t: "agency", id })} />
      </section>

      <section className="pp-road-wrap" aria-labelledby="pp-road-h">
        <div className="pp-sec-h">
          <h3 id="pp-road-h">From first call to referrals</h3>
          <p>{called ? `You've called ${called} of ${agencies.length} agencies, and ${partners} ${partners === 1 ? "is a partner" : "are partners"}.` : "Call each agency once, then follow the road. Tap a stop to see who's there."}</p>
        </div>
        <ol className="pp-road">
          {PATH.map((p, i) => {
            const n = agencies.filter((a) => pathStep(a.call) === i).length;
            return (
              <li key={p.key}>
                <button className={`pp-stop s${i} ${step === i ? "on" : ""}`} aria-pressed={step === i} onClick={() => setStep(step === i ? null : i)}>
                  <span className="pp-stop-dot">{n}</span>
                  <span className="pp-stop-l">{p.label}</span>
                </button>
              </li>
            );
          })}
        </ol>
        {notNow ? <button className={`pp-notnow ${step === -1 ? "on" : ""}`} aria-pressed={step === -1} onClick={() => setStep(step === -1 ? null : -1)}>{notNow} marked &ldquo;not now&rdquo;</button> : null}
      </section>

      <section aria-labelledby="pp-list-h">
        <div className="pp-bar">
          <h3 id="pp-list-h" className="sr-only">Agencies</h3>
          <div className="pp-kinds" role="group" aria-label="Show agencies of one type">
            <button className={`pp-kind ${kind === "all" ? "on" : ""}`} aria-pressed={kind === "all"} onClick={() => setKind("all")}>All <span>{agencies.length}</span></button>
            {KIND_ORDER.filter((k) => agencies.some((a) => a.kind === k)).map((k) => (
              <button key={k} className={`pp-kind ${kind === k ? "on" : ""}`} aria-pressed={kind === k} onClick={() => setKind(kind === k ? "all" : k)}>
                <i style={{ background: KIND[k].color }} />{KIND[k].label} <span>{agencies.filter((a) => a.kind === k).length}</span>
              </button>
            ))}
          </div>
          <label className="pp-search"><Icon name="search" size={15} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search agencies" aria-label="Search agencies" /></label>
          <button className="btn sm pri" onClick={() => show({ t: "add" })}><Icon name="plus" size={14} strokeWidth={2.4} /> Add agency</button>
        </div>

        {rows.length ? (
          <ul className="pp-list">
            {rows.map((x) => {
              const cws = caseworkers.filter((c) => c.agencyId === x.id);
              const n = counts[x.id];
              return (
                <li key={x.id}>
                  <button className={`pp-row ${open && sel?.id === x.id ? "on" : ""}`} onClick={() => show({ t: "agency", id: x.id })} style={{ "--k": KIND[x.kind].color } as React.CSSProperties}>
                    <AgencyMark a={x} />
                    <span className="pp-row-main">
                      <b>{x.name}</b>
                      <span><i className="pp-kdot" />{KIND[x.kind].label}{x.area ? ` · ${x.area}` : ""} · {x.contactRole}</span>
                    </span>
                    <span className="pp-row-stage">
                      <PathDots call={x.call} color={KIND[x.kind].color} />
                      <span>{AGENCY_CALL_LABEL[x.call]}{x.lastCallAt ? ` · ${ago(x.lastCallAt)}` : ""}</span>
                    </span>
                    <span className="pp-row-cw"><Faces people={cws} /></span>
                    <span className={`pp-seal ${x.providerList}`}>{x.providerList === "approved" ? <Icon name="check" size={13} strokeWidth={3} /> : <i />}{LIST[x.providerList]}</span>
                    <span className={`pp-row-refs ${n ? "has" : ""}`}><b>{n}</b><span>{n === 1 ? "referral" : "referrals"}</span></span>
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="pp-empty">
            <svg viewBox="0 0 120 80" width="120" height="80" aria-hidden="true">
              <ellipse cx="60" cy="40" rx="52" ry="28" fill="none" stroke="#cfdad5" strokeDasharray="3 5" />
              <circle cx="60" cy="40" r="11" fill="#ddf1e8" /><path d="M54 41l6-5 6 5v6h-12z" fill="#119a6c" />
              <circle cx="12" cy="36" r="5" fill="#e4ebfc" /><circle cx="104" cy="48" r="6" fill="#fff1cc" /><circle cx="78" cy="13" r="4" fill="#fde4e7" />
            </svg>
            <b>{agencies.length ? "No agencies match" : "Add the agencies near your houses"}</b>
            <p>{agencies.length ? "Try another type or stop on the road." : "VA teams, rapid rehousing, shelters, re-entry, hospitals, churches and job centers. Each one shows up in your network."}</p>
            {agencies.length ? <button className="btn sm" onClick={() => { setKind("all"); setStep(null); setQ(""); }}>Show every agency</button> : <button className="btn sm pri" onClick={() => show({ t: "add" })}>Add agency</button>}
          </div>
        )}
        {rows.length ? <p className="pp-foot">Government agencies are listed first. They refer more often, and their clients usually have steady income.</p> : null}
      </section>

      <Drawer open={open} onClose={close} label={view?.t === "add" ? "Add agency" : view?.t === "announce" ? "New beds announcement" : sel?.name ?? "Agency"}>
        {view?.t === "agency" && sel ? <AgencyView a={sel} placements={refs(sel.id)} onToast={toast.show} /> : null}
        {view?.t === "add" ? <AddAgency onDone={(id) => { setView({ t: "agency", id }); toast.show("Agency added."); }} /> : null}
        {view?.t === "announce" ? <Announce beds={beds} onCopy={toast.show} /> : null}
      </Drawer>
      {toast.node}
    </div>
  );
}

/** The network: your homes in the middle, each agency around them. A line lights up and carries people in once an agency refers. */
function Network({ agencies, counts, beds, onPick }: { agencies: Agency[]; counts: Record<string, number>; beds: number; onPick: (id: string) => void }) {
  const W = 640, H = 360, cx = 320, cy = 182;
  const n = agencies.length;
  const two = n > 9;
  const nodes = agencies.map((a, i) => {
    const t = -Math.PI / 2 + ((i + 0.5) * 2 * Math.PI) / Math.max(n, 1);
    const ring = two && i % 2 ? 0.62 : 1;
    const x = cx + Math.cos(t) * 262 * ring;
    const y = cy + Math.sin(t) * 138 * ring;
    // Bend each line a little, so the web reads as threads rather than spokes.
    const mx = (x + cx) / 2 + (cy - y) * 0.16;
    const my = (y + cy) / 2 + (x - cx) * 0.08;
    const live = a.call === "partner" || counts[a.id] > 0;
    return { a, x, y, r: 15 + Math.min(counts[a.id] ?? 0, 5) * 2.2, d: `M${x.toFixed(1)} ${y.toFixed(1)} Q${mx.toFixed(1)} ${my.toFixed(1)} ${cx} ${cy}`, live };
  });
  const stars = Array.from({ length: 46 }, (_, i) => ({ x: (i * 137.5) % W, y: (i * 89.3 + 17) % H, r: i % 7 === 0 ? 1.4 : 0.8, o: 0.2 + ((i * 37) % 50) / 100 }));

  return (
    <div className="pp-net">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${n} agencies around your homes, ${nodes.filter((x) => x.live).length} of them referring people`}>
        <defs>
          <radialGradient id="ppCore" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#ffe37a" stopOpacity=".55" />
            <stop offset="60%" stopColor="#4fd1a1" stopOpacity=".14" />
            <stop offset="100%" stopColor="#4fd1a1" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="ppLive" x1="0" x2="1">
            <stop offset="0%" stopColor="#4fd1a1" stopOpacity=".25" />
            <stop offset="100%" stopColor="#ffe37a" stopOpacity=".95" />
          </linearGradient>
        </defs>
        {stars.map((s, i) => <circle key={i} cx={s.x} cy={s.y} r={s.r} fill="#fff" opacity={s.o} />)}
        <ellipse cx={cx} cy={cy} rx="262" ry="138" fill="none" stroke="rgba(255,255,255,.08)" strokeDasharray="2 6" />
        {two ? <ellipse cx={cx} cy={cy} rx={262 * 0.62} ry={138 * 0.62} fill="none" stroke="rgba(255,255,255,.06)" strokeDasharray="2 6" /> : null}

        {nodes.map((x) => <path key={`l-${x.a.id}`} d={x.d} className={x.live ? "pp-line live" : "pp-line"} stroke={x.live ? "url(#ppLive)" : "rgba(255,255,255,.18)"} />)}
        {nodes.filter((x) => x.live).map((x, i) => (
          <circle key={`p-${x.a.id}`} r="3.2" fill="#ffe37a" className="pp-pulse">
            <animateMotion dur={`${3.2 + (i % 3) * 0.7}s`} begin={`${(i % 4) * 0.6}s`} repeatCount="indefinite" path={x.d} />
          </circle>
        ))}

        <circle cx={cx} cy={cy} r="74" fill="url(#ppCore)" />
        <circle cx={cx} cy={cy} r="38" fill="#0f2a31" stroke="rgba(255,227,122,.6)" strokeWidth="1.5" />
        <circle cx={cx} cy={cy} r="46" fill="none" stroke="rgba(255,227,122,.18)" className="pp-ring" />
        <g transform={`translate(${cx - 13} ${cy - 22}) scale(1.08)`}>
          <path d="M3 11 12 4l9 7M5 9.5V20h14V9.5" fill="none" stroke="#ffe37a" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          <rect x="10" y="13" width="4" height="4" rx=".6" fill="#ffe37a" />
        </g>
        <text x={cx} y={cy + 20} textAnchor="middle" className="pp-core-n">{beds} open</text>

        {nodes.map((x) => {
          const k = KIND[x.a.kind];
          return (
            <g key={x.a.id} className="pp-node" role="button" tabIndex={0} aria-label={`${x.a.name}, ${AGENCY_CALL_LABEL[x.a.call]}, ${counts[x.a.id]} referrals`}
              onClick={() => onPick(x.a.id)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onPick(x.a.id); } }}>
              {x.live ? <circle cx={x.x} cy={x.y} r={x.r + 7} fill={k.color} opacity=".22" /> : null}
              <circle cx={x.x} cy={x.y} r={x.r} fill={x.live || pathStep(x.a.call) > 0 ? k.color : "#21434a"} stroke={k.color} strokeWidth="2" />
              <text x={x.x} y={x.y + 4} textAnchor="middle" className="pp-node-i">{initials(x.a.name)}</text>
              <text x={x.x} y={x.y + x.r + 15} textAnchor="middle" className="pp-node-l">{x.a.name.length > 22 ? `${x.a.name.slice(0, 21)}…` : x.a.name}</text>
            </g>
          );
        })}
        {!n ? <text x={cx} y={cy + 118} textAnchor="middle" className="pp-node-l">Your agencies show up around your homes</text> : null}
      </svg>
      <div className="pp-legend" aria-hidden="true">
        {KIND_ORDER.filter((k) => agencies.some((a) => a.kind === k)).map((k) => <span key={k}><i style={{ background: KIND[k].color }} />{KIND[k].label}</span>)}
        <span><i className="live" />Refers people</span>
      </div>
    </div>
  );
}

const PLACEMENT_LABEL: Partial<Record<Placement["status"], string>> = { moved_in: "Moved in", declined: "Declined", withdrawn: "Withdrawn" };

/** What a partner has sent you: referrals, moves-in, still on the way, and the average days to a bed. */
function TrackRecord({ placements }: { placements: Placement[] }) {
  const r = partnerRecord(placements);
  const tiles: [string, string][] = [["Referred", String(r.sent)], ["Moved in", String(r.movedIn)], ["On the way", String(r.waiting)], ["Days to a bed", r.days === null ? "–" : String(r.days)]];
  return (
    <div className="pp-dv-sec">
      <h4>Track record</h4>
      <dl className="pp-rec">
        {tiles.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
      </dl>
      <p className="pp-dv-note">{r.movedIn ? `${Math.round((r.movedIn / r.sent) * 100)}% of their referrals moved in${r.days === null ? "" : `, ${r.days} ${r.days === 1 ? "day" : "days"} from referral to a bed on average`}.` : "Nobody they referred has moved in yet."}</p>
    </div>
  );
}

function AgencyView({ a, placements, onToast }: { a: Agency; placements: Placement[]; onToast: (m: string) => void }) {
  const { state, act } = useStore();
  const acc = useAccount();
  const links = useCaseworkers();
  const [cw, setCw] = useState({ name: "", title: "", email: "", phone: "" });
  const people = state.people.filter((p) => p.roles.includes("caseworker") && p.agencyId === a.id);
  const k = KIND[a.kind];
  const s = pathStep(a.call);
  return (
    <div className="pp-dv" style={{ "--k": k.color, "--ks": k.soft } as React.CSSProperties}>
      <header className="pp-dv-h">
        <AgencyMark a={a} size={68} />
        <div>
          <p className="pp-eyebrow dark"><i className="pp-kdot" />{k.label}{a.area ? ` · ${a.area}` : ""}</p>
          <h2>{a.name}</h2>
          <p className="pp-dv-sub">{a.contactRole}{a.phone ? ` · ${a.phone}` : ""}</p>
        </div>
      </header>
      <div className="pp-dv-acts">
        {a.phone ? <a className="btn sm pri" href={`tel:${a.phone.replace(/[^\d+]/g, "")}`}><Icon name="phone" size={14} /> Call</a> : null}
        <Link className="btn sm" href="/partners/calls">Log a call in the call session</Link>
      </div>

      <div className="pp-dv-sec">
        <h4>Where you are</h4>
        <ol className="pp-track" aria-label={`Where you are: ${s < 0 ? "Not now" : PATH[s].label}`}>
          {PATH.map((p, i) => <li key={p.key} className={i < s ? "done" : i === s ? "now" : ""}><i />{p.label}</li>)}
        </ol>
        <p className="pp-dv-note">{AGENCY_CALL_LABEL[a.call]}{a.lastCallAt ? `, ${ago(a.lastCallAt)}` : ""}</p>
      </div>

      {placements.length ? <TrackRecord placements={placements} /> : null}

      <div className="pp-dv-sec">
        <h4 id="pp-list-label">Provider list</h4>
        <div className="pp-seg" role="radiogroup" aria-labelledby="pp-list-label">
          {LIST_ORDER.map((v) => (
            <button key={v} role="radio" aria-checked={a.providerList === v} className={a.providerList === v ? "on" : ""} onClick={() => act((st) => updateAgency(st, a.id, { providerList: v }))}>{LIST[v]}</button>
          ))}
        </div>
        <p className="pp-dv-note">Being on their approved provider list means caseworkers there can place people with you.</p>
      </div>

      {a.notes ? <div className="pp-dv-sec"><h4>Notes</h4><p className="pp-quote">{a.notes}</p></div> : null}

      {a.contacts?.length ? (
        <div className="pp-dv-sec">
          <h4>Who to talk to <span>{a.contacts.length}</span></h4>
          <ul className="pp-cws">
            {a.contacts.map((c) => (
              <li key={`${c.name}-${c.email ?? ""}`}>
                <span className="pp-face lg" style={{ background: faceColor(c.name) }} aria-hidden="true">{initials(c.name)}</span>
                <span>
                  <b>{c.name}</b>
                  <span className="pp-dv-note">{[c.title, c.email, c.phone].filter(Boolean).join(" · ")}{c.linkedin ? <> · <a className="underline" href={c.linkedin} target="_blank" rel="noreferrer">LinkedIn</a></> : null}</span>
                  <span className="pp-dv-note">From {c.source}, {fmtDate(c.foundOn, { month: "short", day: "numeric", year: "numeric" })}. Check it when you reach them.</span>
                </span>
                <span className="pp-cw-portal">
                  {c.email ? <a className="btn sm" href={`mailto:${c.email}`}>Email</a> : null}
                  {c.phone ? <a className="btn sm" href={`tel:${c.phone.replace(/[^\d+]/g, "")}`}>Call</a> : null}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="pp-dv-sec">
        <h4>Caseworkers <span>{people.length}</span></h4>
        <p className="pp-dv-note">Each one can have the partner portal: they refer clients and follow them to move-in, and see only their own clients and your open beds.</p>
        {people.length ? (
          <ul className="pp-cws">
            {people.map((p) => (
              <li key={p.id}>
                <span className="pp-face lg" style={{ background: faceColor(p.name) }} aria-hidden="true">{initials(p.name)}</span>
                <span><PersonLink p={p} /><span className="pp-dv-note">{[p.title, p.email].filter(Boolean).join(" · ") || "No email yet"}</span></span>
                <span className="pp-cw-portal">
                  {acc ? <CaseworkerAccess person={p} links={links} onDone={onToast} /> : null}
                  <a className="btn sm" href={`/partner?as=${encodeURIComponent(p.id)}`} onClick={() => localStorage.setItem("cobunk:sample-partner", p.id)}>{acc ? "Preview their portal" : "Open their portal"}</a>
                </span>
              </li>
            ))}
          </ul>
        ) : <p className="pp-dv-note">None yet. Ask who handles housing, and add them here.</p>}
        <form className="pp-addcw" onSubmit={(e) => { e.preventDefault(); if (!cw.name.trim()) return; act((st, now) => addCaseworker(st, a.id, { ...cw, name: cw.name.trim() }, now).state); setCw({ name: "", title: "", email: "", phone: "" }); }}>
          <input className="pp-line-in" placeholder="Name" value={cw.name} onChange={(e) => setCw({ ...cw, name: e.target.value })} aria-label="Caseworker name" />
          <input className="pp-line-in" placeholder="Job title" value={cw.title} onChange={(e) => setCw({ ...cw, title: e.target.value })} aria-label="Job title" />
          <input className="pp-line-in" type="email" placeholder="Work email" value={cw.email} onChange={(e) => setCw({ ...cw, email: e.target.value })} aria-label="Work email" />
          <button className="btn sm" disabled={!cw.name.trim()}><Icon name="plus" size={13} strokeWidth={2.4} /> Add caseworker</button>
        </form>
      </div>

      <LinkedInFinder a={a} />

      <div className="pp-dv-sec">
        <h4>Referrals <span>{placements.length}</span></h4>
        {placements.length ? (
          <ul className="pp-refs">
            {placements.map((p) => {
              const done = p.status === "moved_in" ? PLACEMENT_STEPS.length : Math.min(p.step, PLACEMENT_STEPS.length);
              return (
                <li key={p.id}>
                  <Link href={`/members/${p.personId}`}>{state.people.find((x) => x.id === p.personId)?.name ?? "Applicant"}</Link>
                  <span className="pp-dv-note">{PLACEMENT_LABEL[p.status] ?? PLACEMENT_STEPS[p.step]?.title ?? "Moved in"}</span>
                  <span className="pp-bar6" aria-hidden="true">{PLACEMENT_STEPS.map((st, i) => <i key={st.key} className={i < done ? "on" : ""} />)}</span>
                </li>
              );
            })}
          </ul>
        ) : <p className="pp-dv-note">None yet. Once they refer someone, each person shows here on the way to move-in.</p>}
      </div>
    </div>
  );
}

function AddAgency({ onDone }: { onDone: (id: string) => void }) {
  const { act } = useStore();
  const [v, setV] = useState({ name: "", area: "", kind: "government" as AgencyKind, contactRole: "", phone: "" });
  // The person you'll network with there. Saved as a caseworker at the agency, so they show on its card and in Contacts.
  const [cw, setCw] = useState({ name: "", email: "", phone: "" });
  const save = () => {
    if (!v.name.trim()) return;
    let id = "";
    act((s, now) => {
      const r = addAgency(s, { ...v, name: v.name.trim(), area: v.area || undefined, phone: v.phone || undefined, contactRole: v.contactRole.trim() || "Front desk" }, now);
      id = r.agencyId;
      if (!cw.name.trim()) return r.state;
      return addCaseworker(r.state, r.agencyId, { name: cw.name.trim(), title: v.contactRole.trim() || undefined, email: cw.email || undefined, phone: cw.phone || undefined }, now).state;
    });
    onDone(id);
  };
  return (
    <form className="pp-dv" onSubmit={(e) => { e.preventDefault(); save(); }} style={{ "--k": KIND[v.kind].color, "--ks": KIND[v.kind].soft } as React.CSSProperties}>
      <header className="pp-dv-h">
        <AgencyMark a={{ name: v.name || "New agency", kind: v.kind, call: "not_called" }} size={68} />
        <div>
          <p className="pp-eyebrow dark">Add agency</p>
          <h2>{v.name.trim() || "A new agency"}</h2>
          <p className="pp-dv-sub">It joins your network and the call queue.</p>
        </div>
      </header>
      <div className="pp-dv-sec">
        <h4 id="pp-kind-label">Type</h4>
        <div className="pp-kinds" role="radiogroup" aria-labelledby="pp-kind-label">
          {KIND_ORDER.map((k) => <button type="button" key={k} role="radio" aria-checked={v.kind === k} className={`pp-kind ${v.kind === k ? "on" : ""}`} onClick={() => setV({ ...v, kind: k })}><i style={{ background: KIND[k].color }} />{KIND[k].label}</button>)}
        </div>
      </div>
      <div className="pp-dv-sec pp-fields">
        <label>Agency name<input className="pp-line-in" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} required autoFocus /></label>
        <label>Area<input className="pp-line-in" value={v.area} onChange={(e) => setV({ ...v, area: e.target.value })} placeholder="Riverside" /></label>
        <label>Main phone<input className="pp-line-in" type="tel" value={v.phone} onChange={(e) => setV({ ...v, phone: e.target.value })} /></label>
      </div>
      <div className="pp-dv-sec pp-fields">
        <h4>Person you talk to</h4>
        <label>Name<input className="pp-line-in" value={cw.name} onChange={(e) => setCw({ ...cw, name: e.target.value })} placeholder="Lindsey Brown" autoComplete="off" /></label>
        <label>Title<input className="pp-line-in" value={v.contactRole} onChange={(e) => setV({ ...v, contactRole: e.target.value })} placeholder="Discharge planner" /></label>
        <label>Email<input className="pp-line-in" type="email" value={cw.email} onChange={(e) => setCw({ ...cw, email: e.target.value })} autoComplete="off" /></label>
        <label>Direct phone<input className="pp-line-in" type="tel" value={cw.phone} onChange={(e) => setCw({ ...cw, phone: e.target.value })} autoComplete="off" /></label>
      </div>
      <button className="btn pri" disabled={!v.name.trim()}>Save agency</button>
    </form>
  );
}

function Announce({ beds, onCopy }: { beds: ReturnType<typeof bedsSoon>; onCopy: (m: string) => void }) {
  const { state } = useStore();
  const caseworkers = state.people.filter((p) => p.roles.includes("caseworker"));
  const emails = caseworkers.map((c) => c.email).filter(Boolean);
  const houses = Array.from(new Set(beds.map((x) => x.h.address)));
  const note = `Hi, this is ${state.org.ownerName} with ${state.org.name}. We have ${beds.length} furnished ${beds.length === 1 ? "room" : "rooms"} opening in the next two weeks${beds.length ? ` at ${houses.join(", ")}` : ""}. Utilities and Wi-Fi are included, and VA benefits, SSI, vouchers and program payments all count as income. Reply or use the portal to refer someone.`;
  return (
    <div className="pp-dv">
      <header className="pp-dv-h">
        <span className="pp-bigbeds" aria-hidden="true">{beds.length}</span>
        <div>
          <p className="pp-eyebrow dark">New beds announcement</p>
          <h2>{beds.length} {beds.length === 1 ? "bed opens" : "beds open"} in the next 2 weeks</h2>
          <p className="pp-dv-sub">For the {caseworkers.length} {caseworkers.length === 1 ? "caseworker" : "caseworkers"} on your list.</p>
        </div>
      </header>
      {houses.length ? (
        <ul className="pp-houses">
          {houses.map((ad) => {
            const n = beds.filter((x) => x.h.address === ad).length;
            return <li key={ad}><span className="pp-wins" aria-hidden="true">{Array.from({ length: Math.min(n, 6) }, (_, i) => <i key={i} />)}</span><b>{ad}</b><span className="pp-dv-note">{n} {n === 1 ? "bed" : "beds"}</span></li>;
          })}
        </ul>
      ) : null}
      <div className="pp-bubble"><p>{note}</p></div>
      <div className="pp-dv-acts">
        <button className="btn sm pri" onClick={() => { navigator.clipboard?.writeText(note); onCopy("Announcement copied."); }}>Copy the note</button>
        <button className="btn sm" disabled={!emails.length} onClick={() => { navigator.clipboard?.writeText(emails.join(", ")); onCopy("Caseworker emails copied. Paste them into BCC."); }}>Copy {emails.length} caseworker {emails.length === 1 ? "email" : "emails"}</button>
      </div>
      <p className="pp-dv-note">You send it. Sending from CoBunk, with unsubscribe, arrives with cloud accounts.</p>
    </div>
  );
}
