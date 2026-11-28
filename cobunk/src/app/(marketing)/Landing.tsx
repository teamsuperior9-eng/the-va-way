"use client";

// The CoBunk landing page. Markup converted from the approved mockup (Landing.dc.html, v35);
// words and numbers live in landing-data.ts. Classes carry an lp- prefix (see landing.css).
/* eslint-disable @next/next/no-html-link-for-pages -- links into the app load a fresh page on purpose,
   so the public site's styles and the app's styles are never on the same page. */

import { Fragment, useState, type CSSProperties } from "react";
import { landingValues, lpc } from "./landing-data";
import { TRIAL_DAYS } from "../../../functions/src/plans";

export default function Landing() {
  const [step, setStep] = useState(0);
  const [menu, setMenu] = useState(false);
  const v = landingValues(step, setStep);
  return (
    <div className="lp">
      <header style={{ position: "sticky", top: "0", zIndex: "20", background: "rgba(11,34,41,.82)", backdropFilter: "blur(12px)", borderBottom: "1px solid rgba(255,255,255,.08)" }}>
        <div className="lp-wrap lp-hbar" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "20px", minHeight: "80px", flexWrap: "wrap" }}>
          <a href="/" style={{ display: "flex", alignItems: "center", gap: "11px", textDecoration: "none", color: "#fff" }}>{" "}
            <span style={{ width: "40px", height: "40px", borderRadius: "12px", background: "linear-gradient(160deg,#1FB47F,#0B7A55)", display: "flex", alignItems: "center", justifyContent: "center", boxShadow: "0 6px 18px rgba(31,180,127,.45), inset 0 1px 0 rgba(255,255,255,.3)" }}>
              <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M3 11 12 4l9 7" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
                <path d="M6 10v10h12V10" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinejoin="round" />
                <rect x="9" y="12" width="2.6" height="3" rx=".5" fill="#FFD45E" />
                <rect x="12.4" y="12" width="2.6" height="3" rx=".5" fill="#FFD45E" />
              </svg>
            </span>{" "}
            <span className="lp-h" style={{ fontSize: "23px", letterSpacing: "-0.04em" }}>{"CoBunk"}
            </span>{" "}
          </a>
          {/* Phones and tablets: the links fold into a menu under this button (see .lp-menu in landing.css). */}
          <button type="button" className="lp-menu" aria-expanded={menu} aria-controls="lp-nav" aria-label={menu ? "Close menu" : "Open menu"} onClick={() => setMenu((m) => !m)}>
            <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
              {menu ? <path d="M6 6l12 12M18 6 6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
            </svg>
          </button>
          <nav id="lp-nav" aria-label="Main" className={menu ? "lp-nav lp-open" : "lp-nav"} onClick={(e) => { if ((e.target as HTMLElement).closest("a")) setMenu(false); }} style={{ display: "flex", gap: "28px", fontWeight: "600", fontSize: "15px", flexWrap: "wrap" }}>
            <a href="#tools" style={{ color: "#D5E2E1", textDecoration: "none" }}>{"Platform"}
            </a>
            <a href="#journey" style={{ color: "#D5E2E1", textDecoration: "none" }}>{"How it works"}
            </a>
            <a href="#pricing" style={{ color: "#D5E2E1", textDecoration: "none" }}>{"Pricing"}
            </a>
            <a href="#who" style={{ color: "#D5E2E1", textDecoration: "none" }}>{"Who it's for"}
            </a>
            <a href="#faq" style={{ color: "#D5E2E1", textDecoration: "none" }}>{"FAQs"}
            </a>
            <a href="/signin" style={{ color: "#fff", textDecoration: "none" }}>{"Sign in"}
            </a>
            <a className="lp-gbtn lp-nav-cta" href="#pricing">{"Start free trial "}
              <span aria-hidden="true">{"↗"}
              </span>
            </a>
          </nav>
          <a className="lp-gbtn lp-hcta" href="#pricing" style={{ minHeight: "46px" }}>{"Start free trial "}
            <span aria-hidden="true">{"↗"}
            </span>
          </a>
        </div>
      </header>
      <section aria-label="CoBunk: every lit window is a filled bed" style={{ position: "relative", overflow: "hidden", color: "#fff", background: "radial-gradient(700px 380px at 80% 22%, rgba(79,209,161,.16), transparent 60%), linear-gradient(180deg, #0B2229 0%, #10303A 30%, #1B4146 56%, #3E6A63 76%, #C99A6C 92%, #E8B37A 100%)" }}>
        <div className="lp-stars lp-stars-hero" aria-hidden="true">
          {v.stars.map((st, st_i) => (
            <span key={st_i} className="lp-star" style={{ left: st.x, top: st.y, width: st.s, height: st.s, animation: `lp-cbTwinkle ${st.t} ease-in-out ${st.d} infinite` }} />
          ))}
        </div>
        <span aria-hidden="true" className="lp-moon" style={{ position: "absolute", right: "7%", top: "70px", width: "84px", height: "84px", borderRadius: "50%", background: "radial-gradient(circle at 35% 35%, #FFF8DE, #F2D98F)", boxShadow: "0 0 70px 24px rgba(255,236,170,.28)" }} />
        <div className="lp-wrap" style={{ position: "relative", display: "flex", flexWrap: "wrap", gap: "40px", alignItems: "center", paddingTop: "70px" }}>
          <div style={{ flex: "1 1 540px", minWidth: "0" }}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: "10px", padding: "10px 18px", borderRadius: "999px", background: "rgba(255,212,94,.12)", border: "1px solid rgba(255,212,94,.4)", fontWeight: "700", fontSize: "14px", color: "#FFE7A3" }}>
              <span className="lp-win lp-lit" aria-hidden="true" style={{ width: "12px" }} />{"The CRM for rent-by-the-room operators"}
            </span>
            <h1 className="lp-h lp-h1" style={{ fontSize: "clamp(50px, 5.8vw, 84px)", marginTop: "28px", color: "#fff" }}>{"Find the house."}
              <br />
              <span className="lp-gl">{"Light every window."}
              </span>
            </h1>
            <p style={{ margin: "26px 0 0", maxWidth: "580px", fontSize: "18px", lineHeight: "1.65", color: "#C9DADA" }}>{"In CoBunk, every bed is a window. Filled beds glow, open beds pulse green, and every tool helps you turn the next light on: finding houses, making offers, filling rooms from caseworkers and your waitlist, and collecting rent."}
            </p>
            <ul style={{ listStyle: "none", padding: "0", margin: "24px 0 0", display: "flex", flexDirection: "column", gap: "12px", fontSize: "16px", lineHeight: "1.5", color: "#E7EFEE" }}>
              <li style={{ display: "flex", gap: "12px" }}>
                <span className="lp-ck" style={{ marginTop: "2px" }}>{"✓"}
                </span>{"Call owners, run the deal math and send lease or seller-finance offers from one screen."}
              </li>
              <li style={{ display: "flex", gap: "12px" }}>
                <span className="lp-ck" style={{ marginTop: "2px" }}>{"✓"}
                </span>{"Give caseworkers a portal with your open beds and match every referral to a room."}
              </li>
              <li style={{ display: "flex", gap: "12px" }}>
                <span className="lp-ck" style={{ marginTop: "2px" }}>{"✓"}
                </span>{"Collect rent through your own Stripe account and see profit house by house."}
              </li>
            </ul>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "14px", marginTop: "32px" }}>
              <a className="lp-gbtn" href="#pricing">{"Start free trial "}
                <span aria-hidden="true">{"→"}
                </span>
              </a>
              <a className="lp-glbtn" href="#journey">
                <span style={{ width: "28px", height: "28px", borderRadius: "50%", background: "#FFD45E", color: "#4A3300", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "11px" }}>{"▶"}
                </span>{"Watch a house light up"}
              </a>
            </div>
            <p style={{ fontSize: "13px", color: "#9FB8B9", margin: "16px 0 0" }}>{TRIAL_DAYS + "-day free trial · No card needed · Your money goes straight to you"}
            </p>
          </div>
          <div className="lp-hx" role="img" aria-label="A sample house at night. Rooms light up one by one as CoBunk takes it from a signed lease to open beds, a matched referral and paid rent." style={{ flex: "1 1 520px", minWidth: "0", position: "relative", height: "590px" }}>
            <svg viewBox="0 0 430 470" aria-hidden="true" style={{ position: "absolute", right: "0", top: "0", width: "82%", height: "470px", overflow: "visible" }}>
              <defs>
                <radialGradient id="hxWarm" cx="30%" cy="15%" r="95%">
                  <stop offset="0" stopColor="#FFE6A6" />
                  <stop offset=".45" stopColor="#E9A95A" />
                  <stop offset="1" stopColor="#8A5A34" />
                </radialGradient>
                <radialGradient id="hxBulb">
                  <stop offset="0" stopColor="#FFF6D2" stopOpacity=".95" />
                  <stop offset=".4" stopColor="#FFD45E" stopOpacity=".45" />
                  <stop offset="1" stopColor="#FFD45E" stopOpacity="0" />
                </radialGradient>
                <radialGradient id="hxPost">
                  <stop offset="0" stopColor="#FFE9A8" stopOpacity=".75" />
                  <stop offset="1" stopColor="#FFD45E" stopOpacity="0" />
                </radialGradient>
                <linearGradient id="hxRoof" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor="#4A332B" />
                  <stop offset="1" stopColor="#2D1E19" />
                </linearGradient>
                <pattern id="hxShingle" width="18" height="10" patternUnits="userSpaceOnUse">
                  <path d="M0 10h18M9 0v5M0 5h18M0 0v5M18 5v5" stroke="rgba(0,0,0,.25)" strokeWidth="1" />
                </pattern>
                <filter id="hxSoft" x="-20%" y="-20%" width="140%" height="140%">
                  <feGaussianBlur stdDeviation="6" />
                </filter>
              </defs>
              <ellipse className="lp-a1" cx="215" cy="452" rx="210" ry="20" fill="#FFD45E" opacity=".25" filter="url(#hxSoft)" />
              <rect x="316" y="66" width="28" height="74" fill="#6B3F2E" />
              <rect x="312" y="60" width="36" height="9" rx="2" fill="#4E2C20" />
              <circle className="lp-smoke" cx="330" cy="54" r="9" fill="#9FB8B9" opacity=".4" />
              <circle className="lp-smoke" cx="333" cy="50" r="8" fill="#9FB8B9" opacity=".35" style={{ animationDelay: "2s" }} />
              <circle className="lp-smoke" cx="328" cy="52" r="7" fill="#9FB8B9" opacity=".3" style={{ animationDelay: "4s" }} />
              <path d="M8 180 L215 44 L422 180 Z" fill="url(#hxRoof)" />
              <path d="M8 180 L215 44 L422 180 Z" fill="url(#hxShingle)" />
              <path d="M2 184 L215 40 L428 184" fill="none" stroke="#1C120E" strokeWidth="8" strokeLinejoin="round" strokeLinecap="round" />
              <path d="M60 176 L215 74 L370 176 Z" fill="#132327" />
              <circle cx="215" cy="132" r="19" fill="#3A2A20" />
              <circle cx="215" cy="132" r="15" fill="#0D2A35" />
              <circle className="lp-a4" cx="215" cy="132" r="15" fill="#FFD45E" />
              <path d="M215 117v30M200 132h30" stroke="#3A2A20" strokeWidth="2.5" />
              <rect x="30" y="176" width="370" height="258" fill="#2B4A4F" />
              <rect x="30" y="176" width="370" height="258" fill="none" stroke="#3E6970" strokeWidth="2" />
              <g aria-hidden="true">
                <rect x="44" y="186" width="166" height="112" fill="#18292D" />
                <rect className="lp-a1" x="44" y="186" width="166" height="112" fill="url(#hxWarm)" />
                <g className="lp-a1" opacity=".9">
                  <rect x="52" y="186" width="1" height="104" fill="rgba(255,255,255,.05)" />
                  <rect x="66" y="186" width="1" height="104" fill="rgba(255,255,255,.05)" />
                  <rect x="80" y="186" width="1" height="104" fill="rgba(255,255,255,.05)" />
                  <rect x="94" y="186" width="1" height="104" fill="rgba(255,255,255,.05)" />
                  <rect x="108" y="186" width="1" height="104" fill="rgba(255,255,255,.05)" />
                  <rect x="122" y="186" width="1" height="104" fill="rgba(255,255,255,.05)" />
                  <rect x="136" y="186" width="1" height="104" fill="rgba(255,255,255,.05)" />
                  <rect x="150" y="186" width="1" height="104" fill="rgba(255,255,255,.05)" />
                  <rect x="164" y="186" width="1" height="104" fill="rgba(255,255,255,.05)" />
                  <rect x="178" y="186" width="1" height="104" fill="rgba(255,255,255,.05)" />
                  <rect x="192" y="186" width="1" height="104" fill="rgba(255,255,255,.05)" />
                  <rect x="206" y="186" width="1" height="104" fill="rgba(255,255,255,.05)" />
                </g>
                <rect x="104.0" y="201" width="46" height="40" rx="3" fill="#3A2A20" />
                <rect x="107.0" y="204" width="40" height="34" rx="1.5" fill="#0D2A35" />
                <circle cx="116.0" cy="212" r="1" fill="#fff" opacity=".8" />
                <circle cx="137.0" cy="218" r=".9" fill="#fff" opacity=".6" />
                <circle cx="127.0" cy="229" r=".8" fill="#fff" opacity=".5" />
                <path d="M127.0 204v34M107.0 221h40" stroke="#3A2A20" strokeWidth="2.5" />
                <g className="lp-a1">
                  <path d="M101.0 199h9v44h-9z" fill="#D9A15B" opacity=".85" />
                  <path d="M144.0 199h9v44h-9z" fill="#D9A15B" opacity=".85" />
                </g>
                <path d="M72 186v16" stroke="#0B1A1D" strokeWidth="1.5" />
                <path d="M65 208l7-6 7 6z" fill="#0B1A1D" />
                <g className="lp-a1">
                  <circle cx="72" cy="210" r="22" fill="url(#hxBulb)" />
                  <circle cx="72" cy="209" r="3.2" fill="#FFF2C4" />
                </g>
                <rect x="176" y="210" width="18" height="14" rx="1.5" fill="#2A4146" stroke="#5A3B28" strokeWidth="2" />
                <path className="lp-a1" d="M178 221l5-5 4 3 4-4 3 6z" fill="#4FD1A1" opacity=".8" />
                <rect x="44" y="290" width="166" height="8" fill="#6E4F38" />
                <rect className="lp-a1" x="44" y="290" width="166" height="8" fill="#9A7050" />
                <ellipse cx="127.0" cy="291" rx="49.8" ry="3" fill="#2E5E57" opacity=".8" />
                <rect x="120.0" y="272" width="14" height="18" rx="1.5" fill="#4A3122" />
                <rect x="124.0" y="265" width="6" height="7" rx="2" fill="#E9D7B0" />
                <circle className="lp-a1" cx="127.0" cy="267" r="9" fill="url(#hxBulb)" />
                <rect x="52" y="254" width="5" height="30" rx="1.5" fill="#5A3B28" />
                <rect x="52" y="276" width="62" height="8" rx="2" fill="#5A3B28" />
                <rect x="55" y="284" width="3" height="5" fill="#3D2819" />
                <rect x="108" y="284" width="3" height="5" fill="#3D2819" />
                <rect x="56" y="267" width="56" height="10" rx="3" fill="#E9E4D8" />
                <rect x="58" y="263" width="14" height="8" rx="3.5" fill="#FFFFFF" />
                <g className="lp-a1">
                  <circle cx="65" cy="265" r="5.2" fill="#C68B59" />
                  <rect x="69" y="263" width="43" height="13" rx="5" fill="#4F8FD9" />
                  <path d="M74 267h32" stroke="rgba(255,255,255,.35)" strokeWidth="1.5" strokeLinecap="round" />
                </g>
                <rect x="140" y="254" width="5" height="30" rx="1.5" fill="#5A3B28" />
                <rect x="140" y="276" width="62" height="8" rx="2" fill="#5A3B28" />
                <rect x="143" y="284" width="3" height="5" fill="#3D2819" />
                <rect x="196" y="284" width="3" height="5" fill="#3D2819" />
                <rect x="144" y="267" width="56" height="10" rx="3" fill="#E9E4D8" />
                <rect x="146" y="263" width="14" height="8" rx="3.5" fill="#FFFFFF" />
                <g className="lp-a1">
                  <circle cx="153" cy="265" r="5.2" fill="#8D5A3B" />
                  <rect x="157" y="263" width="43" height="13" rx="5" fill="#E07A5F" />
                  <path d="M162 267h32" stroke="rgba(255,255,255,.35)" strokeWidth="1.5" strokeLinecap="round" />
                </g>
                <rect x="158" y="190" width="46" height="13" rx="6.5" fill="rgba(11,34,41,.78)" />
                <text x="181" y="199.5" textAnchor="middle" fontSize="9.5" fontWeight="700" fill="#9FB8B9" letterSpacing=".04em" style={{ fontFamily: "var(--font-body), sans-serif" }}>{"ROOM 1"}
                </text>
              </g>
              <g aria-hidden="true">
                <rect x="214" y="186" width="166" height="112" fill="#18292D" />
                <rect className="lp-a4" x="214" y="186" width="166" height="112" fill="url(#hxWarm)" />
                <g className="lp-a4" opacity=".9">
                  <rect x="222" y="186" width="1" height="104" fill="rgba(255,255,255,.05)" />
                  <rect x="236" y="186" width="1" height="104" fill="rgba(255,255,255,.05)" />
                  <rect x="250" y="186" width="1" height="104" fill="rgba(255,255,255,.05)" />
                  <rect x="264" y="186" width="1" height="104" fill="rgba(255,255,255,.05)" />
                  <rect x="278" y="186" width="1" height="104" fill="rgba(255,255,255,.05)" />
                  <rect x="292" y="186" width="1" height="104" fill="rgba(255,255,255,.05)" />
                  <rect x="306" y="186" width="1" height="104" fill="rgba(255,255,255,.05)" />
                  <rect x="320" y="186" width="1" height="104" fill="rgba(255,255,255,.05)" />
                  <rect x="334" y="186" width="1" height="104" fill="rgba(255,255,255,.05)" />
                  <rect x="348" y="186" width="1" height="104" fill="rgba(255,255,255,.05)" />
                  <rect x="362" y="186" width="1" height="104" fill="rgba(255,255,255,.05)" />
                  <rect x="376" y="186" width="1" height="104" fill="rgba(255,255,255,.05)" />
                </g>
                <rect x="274.0" y="201" width="46" height="40" rx="3" fill="#3A2A20" />
                <rect x="277.0" y="204" width="40" height="34" rx="1.5" fill="#0D2A35" />
                <circle cx="286.0" cy="212" r="1" fill="#fff" opacity=".8" />
                <circle cx="307.0" cy="218" r=".9" fill="#fff" opacity=".6" />
                <circle cx="297.0" cy="229" r=".8" fill="#fff" opacity=".5" />
                <path d="M297.0 204v34M277.0 221h40" stroke="#3A2A20" strokeWidth="2.5" />
                <g className="lp-a4">
                  <path d="M271.0 199h9v44h-9z" fill="#D9A15B" opacity=".85" />
                  <path d="M314.0 199h9v44h-9z" fill="#D9A15B" opacity=".85" />
                </g>
                <path d="M242 186v16" stroke="#0B1A1D" strokeWidth="1.5" />
                <path d="M235 208l7-6 7 6z" fill="#0B1A1D" />
                <g className="lp-a4">
                  <circle cx="242" cy="210" r="22" fill="url(#hxBulb)" />
                  <circle cx="242" cy="209" r="3.2" fill="#FFF2C4" />
                </g>
                <rect x="346" y="210" width="18" height="14" rx="1.5" fill="#2A4146" stroke="#5A3B28" strokeWidth="2" />
                <path className="lp-a4" d="M348 221l5-5 4 3 4-4 3 6z" fill="#4FD1A1" opacity=".8" />
                <rect x="214" y="290" width="166" height="8" fill="#6E4F38" />
                <rect className="lp-a4" x="214" y="290" width="166" height="8" fill="#9A7050" />
                <ellipse cx="297.0" cy="291" rx="49.8" ry="3" fill="#2E5E57" opacity=".8" />
                <rect x="290.0" y="272" width="14" height="18" rx="1.5" fill="#4A3122" />
                <rect x="294.0" y="265" width="6" height="7" rx="2" fill="#E9D7B0" />
                <circle className="lp-a4" cx="297.0" cy="267" r="9" fill="url(#hxBulb)" />
                <rect x="222" y="254" width="5" height="30" rx="1.5" fill="#5A3B28" />
                <rect x="222" y="276" width="62" height="8" rx="2" fill="#5A3B28" />
                <rect x="225" y="284" width="3" height="5" fill="#3D2819" />
                <rect x="278" y="284" width="3" height="5" fill="#3D2819" />
                <rect x="226" y="267" width="56" height="10" rx="3" fill="#E9E4D8" />
                <rect x="228" y="263" width="14" height="8" rx="3.5" fill="#FFFFFF" />
                <g className="lp-a3">
                  <circle cx="235" cy="265" r="5.2" fill="#F1C27D" />
                  <rect x="239" y="263" width="43" height="13" rx="5" fill="#7FB069" />
                  <path d="M244 267h32" stroke="rgba(255,255,255,.35)" strokeWidth="1.5" strokeLinecap="round" />
                </g>
                <rect x="310" y="254" width="5" height="30" rx="1.5" fill="#5A3B28" />
                <rect x="310" y="276" width="62" height="8" rx="2" fill="#5A3B28" />
                <rect x="313" y="284" width="3" height="5" fill="#3D2819" />
                <rect x="366" y="284" width="3" height="5" fill="#3D2819" />
                <rect x="314" y="267" width="56" height="10" rx="3" fill="#E9E4D8" />
                <rect x="316" y="263" width="14" height="8" rx="3.5" fill="#FFFFFF" />
                <g className="lp-a4">
                  <circle cx="323" cy="265" r="5.2" fill="#6B4430" />
                  <rect x="327" y="263" width="43" height="13" rx="5" fill="#9B6FD0" />
                  <path d="M332 267h32" stroke="rgba(255,255,255,.35)" strokeWidth="1.5" strokeLinecap="round" />
                </g>
                <rect x="328" y="190" width="46" height="13" rx="6.5" fill="rgba(11,34,41,.78)" />
                <text x="351" y="199.5" textAnchor="middle" fontSize="9.5" fontWeight="700" fill="#9FB8B9" letterSpacing=".04em" style={{ fontFamily: "var(--font-body), sans-serif" }}>{"ROOM 2"}
                </text>
                <g className="lp-ax">
                  <rect className="lp-pulse" x="306" y="250" width="70" height="42" rx="6" fill="rgba(79,209,161,.12)" stroke="#4FD1A1" strokeWidth="2" strokeDasharray="5 4" />
                  <rect x="324" y="237" width="34" height="14" rx="7" fill="#4FD1A1" />
                  <text x="341" y="247" textAnchor="middle" fontSize="8.5" fontWeight="800" fill="#06291D" style={{ fontFamily: "var(--font-body), sans-serif" }}>{"OPEN"}
                  </text>
                </g>
              </g>
              <g aria-hidden="true">
                <rect x="44" y="306" width="166" height="112" fill="#18292D" />
                <rect className="lp-a2" x="44" y="306" width="166" height="112" fill="url(#hxWarm)" />
                <g className="lp-a2" opacity=".9">
                  <rect x="52" y="306" width="1" height="104" fill="rgba(255,255,255,.05)" />
                  <rect x="66" y="306" width="1" height="104" fill="rgba(255,255,255,.05)" />
                  <rect x="80" y="306" width="1" height="104" fill="rgba(255,255,255,.05)" />
                  <rect x="94" y="306" width="1" height="104" fill="rgba(255,255,255,.05)" />
                  <rect x="108" y="306" width="1" height="104" fill="rgba(255,255,255,.05)" />
                  <rect x="122" y="306" width="1" height="104" fill="rgba(255,255,255,.05)" />
                  <rect x="136" y="306" width="1" height="104" fill="rgba(255,255,255,.05)" />
                  <rect x="150" y="306" width="1" height="104" fill="rgba(255,255,255,.05)" />
                  <rect x="164" y="306" width="1" height="104" fill="rgba(255,255,255,.05)" />
                  <rect x="178" y="306" width="1" height="104" fill="rgba(255,255,255,.05)" />
                  <rect x="192" y="306" width="1" height="104" fill="rgba(255,255,255,.05)" />
                  <rect x="206" y="306" width="1" height="104" fill="rgba(255,255,255,.05)" />
                </g>
                <rect x="104.0" y="321" width="46" height="40" rx="3" fill="#3A2A20" />
                <rect x="107.0" y="324" width="40" height="34" rx="1.5" fill="#0D2A35" />
                <circle cx="116.0" cy="332" r="1" fill="#fff" opacity=".8" />
                <circle cx="137.0" cy="338" r=".9" fill="#fff" opacity=".6" />
                <circle cx="127.0" cy="349" r=".8" fill="#fff" opacity=".5" />
                <path d="M127.0 324v34M107.0 341h40" stroke="#3A2A20" strokeWidth="2.5" />
                <g className="lp-a2">
                  <path d="M101.0 319h9v44h-9z" fill="#D9A15B" opacity=".85" />
                  <path d="M144.0 319h9v44h-9z" fill="#D9A15B" opacity=".85" />
                </g>
                <path d="M72 306v16" stroke="#0B1A1D" strokeWidth="1.5" />
                <path d="M65 328l7-6 7 6z" fill="#0B1A1D" />
                <g className="lp-a2">
                  <circle cx="72" cy="330" r="22" fill="url(#hxBulb)" />
                  <circle cx="72" cy="329" r="3.2" fill="#FFF2C4" />
                </g>
                <rect x="176" y="330" width="18" height="14" rx="1.5" fill="#2A4146" stroke="#5A3B28" strokeWidth="2" />
                <path className="lp-a2" d="M178 341l5-5 4 3 4-4 3 6z" fill="#4FD1A1" opacity=".8" />
                <rect x="44" y="410" width="166" height="8" fill="#6E4F38" />
                <rect className="lp-a2" x="44" y="410" width="166" height="8" fill="#9A7050" />
                <ellipse cx="127.0" cy="411" rx="49.8" ry="3" fill="#2E5E57" opacity=".8" />
                <rect x="120.0" y="392" width="14" height="18" rx="1.5" fill="#4A3122" />
                <rect x="124.0" y="385" width="6" height="7" rx="2" fill="#E9D7B0" />
                <circle className="lp-a2" cx="127.0" cy="387" r="9" fill="url(#hxBulb)" />
                <rect x="52" y="374" width="5" height="30" rx="1.5" fill="#5A3B28" />
                <rect x="52" y="396" width="62" height="8" rx="2" fill="#5A3B28" />
                <rect x="55" y="404" width="3" height="5" fill="#3D2819" />
                <rect x="108" y="404" width="3" height="5" fill="#3D2819" />
                <rect x="56" y="387" width="56" height="10" rx="3" fill="#E9E4D8" />
                <rect x="58" y="383" width="14" height="8" rx="3.5" fill="#FFFFFF" />
                <g className="lp-a2">
                  <circle cx="65" cy="385" r="5.2" fill="#8D5A3B" />
                  <rect x="69" y="383" width="43" height="13" rx="5" fill="#E3A33B" />
                  <path d="M74 387h32" stroke="rgba(255,255,255,.35)" strokeWidth="1.5" strokeLinecap="round" />
                </g>
                <rect x="140" y="374" width="5" height="30" rx="1.5" fill="#5A3B28" />
                <rect x="140" y="396" width="62" height="8" rx="2" fill="#5A3B28" />
                <rect x="143" y="404" width="3" height="5" fill="#3D2819" />
                <rect x="196" y="404" width="3" height="5" fill="#3D2819" />
                <rect x="144" y="387" width="56" height="10" rx="3" fill="#E9E4D8" />
                <rect x="146" y="383" width="14" height="8" rx="3.5" fill="#FFFFFF" />
                <g className="lp-a2">
                  <circle cx="153" cy="385" r="5.2" fill="#F1C27D" />
                  <rect x="157" y="383" width="43" height="13" rx="5" fill="#3FA7A0" />
                  <path d="M162 387h32" stroke="rgba(255,255,255,.35)" strokeWidth="1.5" strokeLinecap="round" />
                </g>
                <rect x="158" y="310" width="46" height="13" rx="6.5" fill="rgba(11,34,41,.78)" />
                <text x="181" y="319.5" textAnchor="middle" fontSize="9.5" fontWeight="700" fill="#9FB8B9" letterSpacing=".04em" style={{ fontFamily: "var(--font-body), sans-serif" }}>{"ROOM 3"}
                </text>
              </g>
              <g aria-hidden="true">
                <rect x="214" y="306" width="166" height="112" fill="#18292D" />
                <rect className="lp-a3" x="214" y="306" width="166" height="112" fill="url(#hxWarm)" />
                <g className="lp-a3" opacity=".9">
                  <rect x="222" y="306" width="1" height="104" fill="rgba(255,255,255,.05)" />
                  <rect x="236" y="306" width="1" height="104" fill="rgba(255,255,255,.05)" />
                  <rect x="250" y="306" width="1" height="104" fill="rgba(255,255,255,.05)" />
                  <rect x="264" y="306" width="1" height="104" fill="rgba(255,255,255,.05)" />
                  <rect x="278" y="306" width="1" height="104" fill="rgba(255,255,255,.05)" />
                  <rect x="292" y="306" width="1" height="104" fill="rgba(255,255,255,.05)" />
                  <rect x="306" y="306" width="1" height="104" fill="rgba(255,255,255,.05)" />
                  <rect x="320" y="306" width="1" height="104" fill="rgba(255,255,255,.05)" />
                  <rect x="334" y="306" width="1" height="104" fill="rgba(255,255,255,.05)" />
                  <rect x="348" y="306" width="1" height="104" fill="rgba(255,255,255,.05)" />
                  <rect x="362" y="306" width="1" height="104" fill="rgba(255,255,255,.05)" />
                  <rect x="376" y="306" width="1" height="104" fill="rgba(255,255,255,.05)" />
                </g>
                <rect x="274.0" y="321" width="46" height="40" rx="3" fill="#3A2A20" />
                <rect x="277.0" y="324" width="40" height="34" rx="1.5" fill="#0D2A35" />
                <circle cx="286.0" cy="332" r="1" fill="#fff" opacity=".8" />
                <circle cx="307.0" cy="338" r=".9" fill="#fff" opacity=".6" />
                <circle cx="297.0" cy="349" r=".8" fill="#fff" opacity=".5" />
                <path d="M297.0 324v34M277.0 341h40" stroke="#3A2A20" strokeWidth="2.5" />
                <g className="lp-a3">
                  <path d="M271.0 319h9v44h-9z" fill="#D9A15B" opacity=".85" />
                  <path d="M314.0 319h9v44h-9z" fill="#D9A15B" opacity=".85" />
                </g>
                <path d="M242 306v16" stroke="#0B1A1D" strokeWidth="1.5" />
                <path d="M235 328l7-6 7 6z" fill="#0B1A1D" />
                <g className="lp-a3">
                  <circle cx="242" cy="330" r="22" fill="url(#hxBulb)" />
                  <circle cx="242" cy="329" r="3.2" fill="#FFF2C4" />
                </g>
                <rect x="346" y="330" width="18" height="14" rx="1.5" fill="#2A4146" stroke="#5A3B28" strokeWidth="2" />
                <path className="lp-a3" d="M348 341l5-5 4 3 4-4 3 6z" fill="#4FD1A1" opacity=".8" />
                <rect x="214" y="410" width="166" height="8" fill="#6E4F38" />
                <rect className="lp-a3" x="214" y="410" width="166" height="8" fill="#9A7050" />
                <ellipse cx="297.0" cy="411" rx="49.8" ry="3" fill="#2E5E57" opacity=".8" />
                <rect x="290.0" y="392" width="14" height="18" rx="1.5" fill="#4A3122" />
                <rect x="294.0" y="385" width="6" height="7" rx="2" fill="#E9D7B0" />
                <circle className="lp-a3" cx="297.0" cy="387" r="9" fill="url(#hxBulb)" />
                <rect x="222" y="374" width="5" height="30" rx="1.5" fill="#5A3B28" />
                <rect x="222" y="396" width="62" height="8" rx="2" fill="#5A3B28" />
                <rect x="225" y="404" width="3" height="5" fill="#3D2819" />
                <rect x="278" y="404" width="3" height="5" fill="#3D2819" />
                <rect x="226" y="387" width="56" height="10" rx="3" fill="#E9E4D8" />
                <rect x="228" y="383" width="14" height="8" rx="3.5" fill="#FFFFFF" />
                <g className="lp-a3">
                  <circle cx="235" cy="385" r="5.2" fill="#C68B59" />
                  <rect x="239" y="383" width="43" height="13" rx="5" fill="#D9667B" />
                  <path d="M244 387h32" stroke="rgba(255,255,255,.35)" strokeWidth="1.5" strokeLinecap="round" />
                </g>
                <rect x="310" y="374" width="5" height="30" rx="1.5" fill="#5A3B28" />
                <rect x="310" y="396" width="62" height="8" rx="2" fill="#5A3B28" />
                <rect x="313" y="404" width="3" height="5" fill="#3D2819" />
                <rect x="366" y="404" width="3" height="5" fill="#3D2819" />
                <rect x="314" y="387" width="56" height="10" rx="3" fill="#E9E4D8" />
                <rect x="316" y="383" width="14" height="8" rx="3.5" fill="#FFFFFF" />
                <g className="lp-a3">
                  <circle cx="323" cy="385" r="5.2" fill="#6B4430" />
                  <rect x="327" y="383" width="43" height="13" rx="5" fill="#5B7DB1" />
                  <path d="M332 387h32" stroke="rgba(255,255,255,.35)" strokeWidth="1.5" strokeLinecap="round" />
                </g>
                <rect x="328" y="310" width="46" height="13" rx="6.5" fill="rgba(11,34,41,.78)" />
                <text x="351" y="319.5" textAnchor="middle" fontSize="9.5" fontWeight="700" fill="#9FB8B9" letterSpacing=".04em" style={{ fontFamily: "var(--font-body), sans-serif" }}>{"ROOM 4"}
                </text>
              </g>
              <rect x="30" y="176" width="370" height="10" fill="#355A60" />
              <rect x="30" y="298" width="370" height="8" fill="#355A60" />
              <rect x="30" y="418" width="370" height="16" fill="#243B3F" />
              <rect x="210" y="186" width="4" height="232" fill="#355A60" />
              <path d="M30 186v232M400 186v232" stroke="#4E8088" strokeWidth="2" strokeDasharray="2 5" opacity=".6" />
              <g transform="translate(215 446)">
                <rect x="-58" y="-11" width="116" height="22" rx="11" fill="#0B2229" stroke="rgba(255,255,255,.18)" />
                <text x="0" y="4" textAnchor="middle" fontSize="11" fontWeight="800" fill="#FFE7A3" style={{ fontFamily: "var(--font-head), sans-serif" }}>{"418 PINE ST"}
                </text>
              </g>
              <ellipse cx="22" cy="436" rx="26" ry="14" fill="#173A31" />
              <ellipse cx="410" cy="438" rx="22" ry="12" fill="#173A31" />
              <circle cx="424" cy="336" r="44" fill="url(#hxPost)" />
              <rect x="422" y="340" width="4" height="100" fill="#0B1A1D" />
              <path d="M414 340h20l-4-12h-12z" fill="#0B1A1D" />
              <circle cx="424" cy="336" r="5" fill="#FFF2C4" />
            </svg>
            <div className="lp-dglass" style={{ position: "absolute", left: "0", top: "6px", width: "206px", padding: "14px 16px", boxShadow: "0 20px 40px rgba(0,0,0,.3)" }}>
              <div style={{ fontSize: "11px", fontWeight: "700", letterSpacing: ".12em", textTransform: "uppercase", color: "#A9C4C4" }}>{"Tonight · Pine St"}
              </div>
              <div style={{ position: "relative", height: "26px", marginTop: "6px", fontFamily: "var(--font-head), sans-serif", fontWeight: "800", fontSize: "20px", color: "#fff" }}>
                <span className="lp-n lp-n1">{"2 of 8 beds lit"}
                </span>
                <span className="lp-n lp-n2">{"4 of 8 beds lit"}
                </span>
                <span className="lp-n lp-n3">{"7 of 8 beds lit"}
                </span>
                <span className="lp-n lp-n4">{"8 of 8 beds lit"}
                </span>
              </div>
              <div style={{ display: "flex", gap: "4px", marginTop: "10px" }}>
                <span className="lp-lw">
                  <span className="lp-win" />
                  <span className="lp-on lp-a1" />
                </span>
                <span className="lp-lw">
                  <span className="lp-win" />
                  <span className="lp-on lp-a1" />
                </span>
                <span className="lp-lw">
                  <span className="lp-win" />
                  <span className="lp-on lp-a2" />
                </span>
                <span className="lp-lw">
                  <span className="lp-win" />
                  <span className="lp-on lp-a2" />
                </span>
                <span className="lp-lw">
                  <span className="lp-win" />
                  <span className="lp-on lp-a3" />
                </span>
                <span className="lp-lw">
                  <span className="lp-win" />
                  <span className="lp-on lp-a3" />
                </span>
                <span className="lp-lw">
                  <span className="lp-win" />
                  <span className="lp-on lp-a3" />
                </span>
                <span className="lp-lw">
                  <span className="lp-win" />
                  <span className="lp-on lp-a4" />
                </span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginTop: "12px", paddingTop: "10px", borderTop: "1px solid rgba(255,255,255,.12)", fontSize: "12.5px", color: "#A9C4C4" }}>{"Rent this month"}
                <b style={{ position: "relative", display: "inline-block", width: "62px", height: "18px", textAlign: "right", fontFamily: "var(--font-head), sans-serif", color: "#FFD45E", fontSize: "15px" }}>
                  <span className="lp-n lp-n1" style={{ right: "0", left: "auto" }}>{"$2,000"}
                  </span>
                  <span className="lp-n lp-n2" style={{ right: "0", left: "auto" }}>{"$4,000"}
                  </span>
                  <span className="lp-n lp-n3" style={{ right: "0", left: "auto" }}>{"$7,000"}
                  </span>
                  <span className="lp-n lp-n4" style={{ right: "0", left: "auto" }}>{"$8,000"}
                  </span>
                </b>
              </div>
            </div>
            <div className="lp-glass" style={{ position: "absolute", left: "0", bottom: "0", width: "292px", padding: "14px 16px 12px", color: "var(--ink)" }}>
              <div style={{ display: "flex", gap: "4px", marginBottom: "12px" }}>
                <span className="lp-sg">
                  <i style={{ animationDelay: "0s" }} />
                  <span style={{ animation: "lp-hxTxt 12s ease-in-out 0s infinite" }}>{"1 Find"}
                  </span>
                </span>
                <span className="lp-sg">
                  <i style={{ animationDelay: "3s" }} />
                  <span style={{ animation: "lp-hxTxt 12s ease-in-out 3s infinite" }}>{"2 Launch"}
                  </span>
                </span>
                <span className="lp-sg">
                  <i style={{ animationDelay: "6s" }} />
                  <span style={{ animation: "lp-hxTxt 12s ease-in-out 6s infinite" }}>{"3 Fill"}
                  </span>
                </span>
                <span className="lp-sg">
                  <i style={{ animationDelay: "9s" }} />
                  <span style={{ animation: "lp-hxTxt 12s ease-in-out 9s infinite" }}>{"4 Run"}
                  </span>
                </span>
              </div>
              <div style={{ position: "relative", height: "66px" }}>
                <div className="lp-ev" style={{ display: "flex", gap: "12px", alignItems: "flex-start" }}>
                  <span style={{ width: "38px", height: "38px", borderRadius: "12px", background: "#FFF0A6", display: "flex", alignItems: "center", justifyContent: "center", flex: "none" }}>
                    <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="#6C4A00" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M6 3h12v18H6zM9 8h6M9 12h6M9 16h3" />
                    </svg>
                  </span>
                  <span style={{ minWidth: "0" }}>
                    <b style={{ fontFamily: "var(--font-head), sans-serif", fontSize: "15px", display: "block" }}>{"Owner said yes"}
                    </b>
                    <span style={{ fontSize: "12.5px", lineHeight: "1.4", color: "var(--muted)" }}>{"Lease signed for 418 Pine St · house record and launch steps created"}
                    </span>
                  </span>
                </div>
                <div className="lp-ev lp-d1" style={{ display: "flex", gap: "12px", alignItems: "flex-start" }}>
                  <span style={{ width: "38px", height: "38px", borderRadius: "12px", background: "#DDF1E8", display: "flex", alignItems: "center", justifyContent: "center", flex: "none" }}>
                    <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="#0B5D43" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M4 21V8l8-5 8 5v13M12 10v7M9 14l3 3 3-3" />
                    </svg>
                  </span>
                  <span style={{ minWidth: "0" }}>
                    <b style={{ fontFamily: "var(--font-head), sans-serif", fontSize: "15px", display: "block" }}>{"Beds are open"}
                    </b>
                    <span style={{ fontSize: "12.5px", lineHeight: "1.4", color: "var(--muted)" }}>{"Listing posted and 4 open beds sent to 3 caseworkers"}
                    </span>
                  </span>
                </div>
                <div className="lp-ev lp-d2" style={{ display: "flex", gap: "12px", alignItems: "flex-start" }}>
                  <span style={{ width: "38px", height: "38px", borderRadius: "12px", background: "#E4E9FB", display: "flex", alignItems: "center", justifyContent: "center", flex: "none" }}>
                    <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="#2B45A8" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM8.5 12l2.5 2.5 4.5-5" />
                    </svg>
                  </span>
                  <span style={{ minWidth: "0" }}>
                    <b style={{ fontFamily: "var(--font-head), sans-serif", fontSize: "15px", display: "block" }}>{"Referral matched"}
                    </b>
                    <span style={{ fontSize: "12.5px", lineHeight: "1.4", color: "var(--muted)" }}>{"Derrick H. → Room 2 · agreement signed, moving in Dec 20"}
                    </span>
                  </span>
                </div>
                <div className="lp-ev lp-d3" style={{ display: "flex", gap: "12px", alignItems: "flex-start" }}>
                  <span style={{ width: "38px", height: "38px", borderRadius: "12px", background: "#FFF0A6", display: "flex", alignItems: "center", justifyContent: "center", flex: "none" }}>
                    <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="#6C4A00" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M12 3v18M17 7H9.5a2.5 2.5 0 0 0 0 5h5a2.5 2.5 0 0 1 0 5H6" />
                    </svg>
                  </span>
                  <span style={{ minWidth: "0" }}>
                    <b style={{ fontFamily: "var(--font-head), sans-serif", fontSize: "15px", display: "block" }}>{"Rent paid · $1,000"}
                    </b>
                    <span style={{ fontSize: "12.5px", lineHeight: "1.4", color: "var(--muted)" }}>{"Paid in the member app · goes straight to your Stripe"}
                    </span>
                  </span>
                </div>
              </div>
              <div style={{ fontSize: "10.5px", color: "#8A979B", marginTop: "6px" }}>{"Sample house and names · for illustration"}
              </div>
            </div>
          </div>
        </div>
        <div className="lp-street" style={{ position: "relative", marginTop: "40px" }}>
          <div className="lp-wrap" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "14px", flexWrap: "wrap", marginBottom: "6px", position: "relative", zIndex: "2" }}>
            <span className="lp-dglass" style={{ display: "inline-flex", alignItems: "center", gap: "14px", padding: "12px 18px", fontSize: "14px", flexWrap: "wrap" }}>
              <b style={{ fontFamily: "var(--font-head), sans-serif", fontSize: "16px" }}>{"Tonight on your street"}
              </b>
              <span style={{ color: "#FFD45E", fontWeight: "800" }}>{"31 of 34 windows lit"}
              </span>
              <span style={{ color: "#A9C4C4" }}>{"$27,900 rent in · 1 opening Dec 20 · 1 for rent"}
              </span>
            </span>
            <span style={{ display: "inline-flex", gap: "16px", flexWrap: "wrap", alignItems: "center" }}>
              <span className="lp-lg">
                <span className="lp-win lp-lit" style={{ width: "12px" }} />{"Filled bed"}
              </span>
              <span className="lp-lg">
                <span className="lp-win lp-open" style={{ width: "12px" }} />{"Open bed"}
              </span>
              <span className="lp-lg">
                <span style={{ width: "10px", height: "10px", borderRadius: "50%", background: "#E5484D", boxShadow: "0 0 0 2px #fff" }} />{"Rent late"}
              </span>
              <span className="lp-lg" style={{ color: "rgba(255,255,255,.6)" }}>{"Hover a house · sample data"}
              </span>
            </span>
          </div>
          <svg viewBox="0 0 1440 440" role="img" aria-label="A sample street at night. Five houses, 31 of 34 windows lit, one house opening Dec 20 and one house for rent. Hover a house to see its numbers." style={{ display: "block", width: "100%", height: "auto", overflow: "visible" }}>
            <defs>
              <linearGradient id="stLit" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#FFF4CC" />
                <stop offset=".55" stopColor="#FFD45E" />
                <stop offset="1" stopColor="#F0AC2E" />
              </linearGradient>
              <radialGradient id="stBulb">
                <stop offset="0" stopColor="#FFF2C4" stopOpacity=".9" />
                <stop offset="1" stopColor="#FFD45E" stopOpacity="0" />
              </radialGradient>
              <linearGradient id="stCone" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#FFD45E" stopOpacity=".30" />
                <stop offset=".7" stopColor="#FFC94A" stopOpacity=".08" />
                <stop offset="1" stopColor="#FFC94A" stopOpacity="0" />
              </linearGradient>
              <linearGradient id="stBeam" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0" stopColor="#FFF6D8" stopOpacity=".55" />
                <stop offset="1" stopColor="#FFF6D8" stopOpacity="0" />
              </linearGradient>
              <linearGradient id="stRoad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#14272C" />
                <stop offset="1" stopColor="#0A171A" />
              </linearGradient>
              <pattern id="stBrick" width="16" height="8" patternUnits="userSpaceOnUse">
                <path d="M0 8h16M0 4h16M8 0v4M0 4v4M16 4v4" stroke="rgba(0,0,0,.18)" strokeWidth="1" />
              </pattern>
              <filter id="stBlur" x="-50%" y="-50%" width="200%" height="200%">
                <feGaussianBlur stdDeviation="5" />
              </filter>
              <filter id="stBlur2" x="-50%" y="-50%" width="200%" height="200%">
                <feGaussianBlur stdDeviation="12" />
              </filter>
              <filter id="stShadow" x="-20%" y="-20%" width="140%" height="160%">
                <feDropShadow dx="0" dy="10" stdDeviation="10" floodColor="#000" floodOpacity=".35" />
              </filter>
            </defs>
            <g opacity=".55">
              <rect x="0" y="210" width="58" height="120" fill="#16343A" />
              <rect x="16" y="218" width="3" height="4" fill="#FFD45E" opacity="0.62" />
              <rect x="26" y="218" width="3" height="4" fill="#FFD45E" opacity="0.51" />
              <rect x="46" y="218" width="3" height="4" fill="#FFD45E" opacity="0.29" />
              <rect x="36" y="230" width="3" height="4" fill="#FFD45E" opacity="0.50" />
              <rect x="26" y="242" width="3" height="4" fill="#FFD45E" opacity="0.51" />
              <rect x="36" y="242" width="3" height="4" fill="#FFD45E" opacity="0.35" />
              <rect x="6" y="254" width="3" height="4" fill="#FFD45E" opacity="0.44" />
              <rect x="6" y="266" width="3" height="4" fill="#FFD45E" opacity="0.51" />
              <rect x="16" y="266" width="3" height="4" fill="#FFD45E" opacity="0.29" />
              <rect x="26" y="290" width="3" height="4" fill="#FFD45E" opacity="0.60" />
              <rect x="36" y="290" width="3" height="4" fill="#FFD45E" opacity="0.39" />
              <rect x="64" y="180" width="40" height="150" fill="#16343A" />
              <rect x="80" y="188" width="3" height="4" fill="#FFD45E" opacity="0.48" />
              <rect x="90" y="188" width="3" height="4" fill="#FFD45E" opacity="0.40" />
              <rect x="70" y="212" width="3" height="4" fill="#FFD45E" opacity="0.50" />
              <rect x="80" y="236" width="3" height="4" fill="#FFD45E" opacity="0.29" />
              <rect x="80" y="248" width="3" height="4" fill="#FFD45E" opacity="0.58" />
              <rect x="80" y="296" width="3" height="4" fill="#FFD45E" opacity="0.38" />
              <rect x="110" y="226" width="40" height="104" fill="#16343A" />
              <rect x="116" y="234" width="3" height="4" fill="#FFD45E" opacity="0.45" />
              <rect x="126" y="270" width="3" height="4" fill="#FFD45E" opacity="0.33" />
              <rect x="126" y="294" width="3" height="4" fill="#FFD45E" opacity="0.44" />
              <rect x="162" y="210" width="58" height="120" fill="#16343A" />
              <rect x="208" y="218" width="3" height="4" fill="#FFD45E" opacity="0.65" />
              <rect x="168" y="242" width="3" height="4" fill="#FFD45E" opacity="0.54" />
              <rect x="178" y="242" width="3" height="4" fill="#FFD45E" opacity="0.28" />
              <rect x="188" y="242" width="3" height="4" fill="#FFD45E" opacity="0.32" />
              <rect x="208" y="242" width="3" height="4" fill="#FFD45E" opacity="0.25" />
              <rect x="168" y="254" width="3" height="4" fill="#FFD45E" opacity="0.30" />
              <rect x="188" y="254" width="3" height="4" fill="#FFD45E" opacity="0.64" />
              <rect x="208" y="254" width="3" height="4" fill="#FFD45E" opacity="0.36" />
              <rect x="188" y="266" width="3" height="4" fill="#FFD45E" opacity="0.63" />
              <rect x="178" y="278" width="3" height="4" fill="#FFD45E" opacity="0.30" />
              <rect x="168" y="290" width="3" height="4" fill="#FFD45E" opacity="0.26" />
              <rect x="198" y="290" width="3" height="4" fill="#FFD45E" opacity="0.49" />
              <rect x="208" y="290" width="3" height="4" fill="#FFD45E" opacity="0.49" />
              <rect x="232" y="200" width="34" height="130" fill="#16343A" />
              <rect x="258" y="244" width="3" height="4" fill="#FFD45E" opacity="0.36" />
              <rect x="258" y="256" width="3" height="4" fill="#FFD45E" opacity="0.47" />
              <rect x="248" y="280" width="3" height="4" fill="#FFD45E" opacity="0.52" />
              <rect x="272" y="210" width="34" height="120" fill="#16343A" />
              <rect x="278" y="218" width="3" height="4" fill="#FFD45E" opacity="0.46" />
              <rect x="298" y="230" width="3" height="4" fill="#FFD45E" opacity="0.66" />
              <rect x="278" y="254" width="3" height="4" fill="#FFD45E" opacity="0.42" />
              <rect x="298" y="254" width="3" height="4" fill="#FFD45E" opacity="0.65" />
              <rect x="298" y="266" width="3" height="4" fill="#FFD45E" opacity="0.68" />
              <rect x="278" y="290" width="3" height="4" fill="#FFD45E" opacity="0.32" />
              <rect x="298" y="290" width="3" height="4" fill="#FFD45E" opacity="0.52" />
              <rect x="312" y="160" width="46" height="170" fill="#16343A" />
              <rect x="328" y="180" width="3" height="4" fill="#FFD45E" opacity="0.26" />
              <rect x="328" y="204" width="3" height="4" fill="#FFD45E" opacity="0.36" />
              <rect x="348" y="216" width="3" height="4" fill="#FFD45E" opacity="0.66" />
              <rect x="328" y="252" width="3" height="4" fill="#FFD45E" opacity="0.45" />
              <rect x="338" y="252" width="3" height="4" fill="#FFD45E" opacity="0.25" />
              <rect x="318" y="264" width="3" height="4" fill="#FFD45E" opacity="0.46" />
              <rect x="348" y="276" width="3" height="4" fill="#FFD45E" opacity="0.50" />
              <rect x="370" y="240" width="34" height="90" fill="#16343A" />
              <rect x="410" y="226" width="46" height="104" fill="#16343A" />
              <rect x="416" y="234" width="3" height="4" fill="#FFD45E" opacity="0.45" />
              <rect x="426" y="234" width="3" height="4" fill="#FFD45E" opacity="0.36" />
              <rect x="436" y="234" width="3" height="4" fill="#FFD45E" opacity="0.55" />
              <rect x="426" y="246" width="3" height="4" fill="#FFD45E" opacity="0.57" />
              <rect x="446" y="246" width="3" height="4" fill="#FFD45E" opacity="0.65" />
              <rect x="426" y="258" width="3" height="4" fill="#FFD45E" opacity="0.68" />
              <rect x="436" y="270" width="3" height="4" fill="#FFD45E" opacity="0.44" />
              <rect x="426" y="282" width="3" height="4" fill="#FFD45E" opacity="0.39" />
              <rect x="446" y="282" width="3" height="4" fill="#FFD45E" opacity="0.50" />
              <rect x="426" y="294" width="3" height="4" fill="#FFD45E" opacity="0.40" />
              <rect x="456" y="210" width="34" height="120" fill="#16343A" />
              <rect x="472" y="218" width="3" height="4" fill="#FFD45E" opacity="0.37" />
              <rect x="482" y="218" width="3" height="4" fill="#FFD45E" opacity="0.60" />
              <rect x="472" y="230" width="3" height="4" fill="#FFD45E" opacity="0.44" />
              <rect x="482" y="242" width="3" height="4" fill="#FFD45E" opacity="0.66" />
              <rect x="482" y="254" width="3" height="4" fill="#FFD45E" opacity="0.28" />
              <rect x="482" y="266" width="3" height="4" fill="#FFD45E" opacity="0.67" />
              <rect x="482" y="278" width="3" height="4" fill="#FFD45E" opacity="0.64" />
              <rect x="462" y="290" width="3" height="4" fill="#FFD45E" opacity="0.64" />
              <rect x="502" y="180" width="40" height="150" fill="#16343A" />
              <rect x="518" y="188" width="3" height="4" fill="#FFD45E" opacity="0.57" />
              <rect x="528" y="200" width="3" height="4" fill="#FFD45E" opacity="0.67" />
              <rect x="528" y="212" width="3" height="4" fill="#FFD45E" opacity="0.45" />
              <rect x="518" y="236" width="3" height="4" fill="#FFD45E" opacity="0.26" />
              <rect x="528" y="284" width="3" height="4" fill="#FFD45E" opacity="0.35" />
              <rect x="508" y="296" width="3" height="4" fill="#FFD45E" opacity="0.65" />
              <rect x="528" y="296" width="3" height="4" fill="#FFD45E" opacity="0.70" />
              <rect x="542" y="240" width="46" height="90" fill="#16343A" />
              <rect x="548" y="248" width="3" height="4" fill="#FFD45E" opacity="0.58" />
              <rect x="568" y="248" width="3" height="4" fill="#FFD45E" opacity="0.29" />
              <rect x="568" y="272" width="3" height="4" fill="#FFD45E" opacity="0.45" />
              <rect x="578" y="296" width="3" height="4" fill="#FFD45E" opacity="0.42" />
              <rect x="594" y="160" width="58" height="170" fill="#16343A" />
              <rect x="630" y="168" width="3" height="4" fill="#FFD45E" opacity="0.62" />
              <rect x="640" y="168" width="3" height="4" fill="#FFD45E" opacity="0.51" />
              <rect x="630" y="180" width="3" height="4" fill="#FFD45E" opacity="0.68" />
              <rect x="600" y="192" width="3" height="4" fill="#FFD45E" opacity="0.65" />
              <rect x="630" y="204" width="3" height="4" fill="#FFD45E" opacity="0.62" />
              <rect x="630" y="228" width="3" height="4" fill="#FFD45E" opacity="0.56" />
              <rect x="630" y="240" width="3" height="4" fill="#FFD45E" opacity="0.27" />
              <rect x="630" y="252" width="3" height="4" fill="#FFD45E" opacity="0.26" />
              <rect x="630" y="264" width="3" height="4" fill="#FFD45E" opacity="0.67" />
              <rect x="600" y="276" width="3" height="4" fill="#FFD45E" opacity="0.49" />
              <rect x="658" y="226" width="34" height="104" fill="#16343A" />
              <rect x="684" y="234" width="3" height="4" fill="#FFD45E" opacity="0.53" />
              <rect x="664" y="246" width="3" height="4" fill="#FFD45E" opacity="0.52" />
              <rect x="684" y="258" width="3" height="4" fill="#FFD45E" opacity="0.47" />
              <rect x="684" y="270" width="3" height="4" fill="#FFD45E" opacity="0.35" />
              <rect x="704" y="180" width="46" height="150" fill="#16343A" />
              <rect x="730" y="188" width="3" height="4" fill="#FFD45E" opacity="0.46" />
              <rect x="740" y="200" width="3" height="4" fill="#FFD45E" opacity="0.68" />
              <rect x="710" y="212" width="3" height="4" fill="#FFD45E" opacity="0.51" />
              <rect x="720" y="212" width="3" height="4" fill="#FFD45E" opacity="0.49" />
              <rect x="740" y="212" width="3" height="4" fill="#FFD45E" opacity="0.62" />
              <rect x="730" y="236" width="3" height="4" fill="#FFD45E" opacity="0.25" />
              <rect x="730" y="248" width="3" height="4" fill="#FFD45E" opacity="0.40" />
              <rect x="720" y="260" width="3" height="4" fill="#FFD45E" opacity="0.59" />
              <rect x="740" y="260" width="3" height="4" fill="#FFD45E" opacity="0.67" />
              <rect x="730" y="296" width="3" height="4" fill="#FFD45E" opacity="0.30" />
              <rect x="756" y="210" width="46" height="120" fill="#16343A" />
              <rect x="782" y="230" width="3" height="4" fill="#FFD45E" opacity="0.59" />
              <rect x="782" y="242" width="3" height="4" fill="#FFD45E" opacity="0.29" />
              <rect x="782" y="254" width="3" height="4" fill="#FFD45E" opacity="0.64" />
              <rect x="782" y="266" width="3" height="4" fill="#FFD45E" opacity="0.44" />
              <rect x="792" y="290" width="3" height="4" fill="#FFD45E" opacity="0.54" />
              <rect x="802" y="160" width="46" height="170" fill="#16343A" />
              <rect x="828" y="180" width="3" height="4" fill="#FFD45E" opacity="0.34" />
              <rect x="838" y="180" width="3" height="4" fill="#FFD45E" opacity="0.40" />
              <rect x="808" y="192" width="3" height="4" fill="#FFD45E" opacity="0.36" />
              <rect x="828" y="216" width="3" height="4" fill="#FFD45E" opacity="0.37" />
              <rect x="808" y="228" width="3" height="4" fill="#FFD45E" opacity="0.48" />
              <rect x="838" y="228" width="3" height="4" fill="#FFD45E" opacity="0.37" />
              <rect x="828" y="252" width="3" height="4" fill="#FFD45E" opacity="0.26" />
              <rect x="838" y="264" width="3" height="4" fill="#FFD45E" opacity="0.43" />
              <rect x="818" y="288" width="3" height="4" fill="#FFD45E" opacity="0.32" />
              <rect x="860" y="240" width="40" height="90" fill="#16343A" />
              <rect x="876" y="248" width="3" height="4" fill="#FFD45E" opacity="0.60" />
              <rect x="866" y="272" width="3" height="4" fill="#FFD45E" opacity="0.36" />
              <rect x="866" y="284" width="3" height="4" fill="#FFD45E" opacity="0.28" />
              <rect x="900" y="180" width="70" height="150" fill="#16343A" />
              <rect x="916" y="200" width="3" height="4" fill="#FFD45E" opacity="0.44" />
              <rect x="936" y="200" width="3" height="4" fill="#FFD45E" opacity="0.34" />
              <rect x="906" y="212" width="3" height="4" fill="#FFD45E" opacity="0.35" />
              <rect x="926" y="224" width="3" height="4" fill="#FFD45E" opacity="0.38" />
              <rect x="946" y="224" width="3" height="4" fill="#FFD45E" opacity="0.47" />
              <rect x="956" y="224" width="3" height="4" fill="#FFD45E" opacity="0.59" />
              <rect x="906" y="236" width="3" height="4" fill="#FFD45E" opacity="0.46" />
              <rect x="936" y="236" width="3" height="4" fill="#FFD45E" opacity="0.53" />
              <rect x="926" y="248" width="3" height="4" fill="#FFD45E" opacity="0.52" />
              <rect x="946" y="248" width="3" height="4" fill="#FFD45E" opacity="0.26" />
              <rect x="926" y="260" width="3" height="4" fill="#FFD45E" opacity="0.45" />
              <rect x="956" y="260" width="3" height="4" fill="#FFD45E" opacity="0.29" />
              <rect x="906" y="272" width="3" height="4" fill="#FFD45E" opacity="0.34" />
              <rect x="936" y="284" width="3" height="4" fill="#FFD45E" opacity="0.29" />
              <rect x="946" y="284" width="3" height="4" fill="#FFD45E" opacity="0.44" />
              <rect x="970" y="200" width="34" height="130" fill="#16343A" />
              <rect x="976" y="220" width="3" height="4" fill="#FFD45E" opacity="0.41" />
              <rect x="996" y="220" width="3" height="4" fill="#FFD45E" opacity="0.43" />
              <rect x="996" y="232" width="3" height="4" fill="#FFD45E" opacity="0.27" />
              <rect x="976" y="244" width="3" height="4" fill="#FFD45E" opacity="0.66" />
              <rect x="976" y="292" width="3" height="4" fill="#FFD45E" opacity="0.59" />
              <rect x="1004" y="210" width="34" height="120" fill="#16343A" />
              <rect x="1010" y="218" width="3" height="4" fill="#FFD45E" opacity="0.57" />
              <rect x="1010" y="242" width="3" height="4" fill="#FFD45E" opacity="0.47" />
              <rect x="1020" y="242" width="3" height="4" fill="#FFD45E" opacity="0.67" />
              <rect x="1020" y="254" width="3" height="4" fill="#FFD45E" opacity="0.36" />
              <rect x="1030" y="278" width="3" height="4" fill="#FFD45E" opacity="0.43" />
              <rect x="1038" y="240" width="40" height="90" fill="#16343A" />
              <rect x="1064" y="248" width="3" height="4" fill="#FFD45E" opacity="0.29" />
              <rect x="1054" y="296" width="3" height="4" fill="#FFD45E" opacity="0.63" />
              <rect x="1090" y="180" width="58" height="150" fill="#16343A" />
              <rect x="1126" y="188" width="3" height="4" fill="#FFD45E" opacity="0.36" />
              <rect x="1106" y="200" width="3" height="4" fill="#FFD45E" opacity="0.28" />
              <rect x="1106" y="212" width="3" height="4" fill="#FFD45E" opacity="0.46" />
              <rect x="1116" y="212" width="3" height="4" fill="#FFD45E" opacity="0.25" />
              <rect x="1136" y="224" width="3" height="4" fill="#FFD45E" opacity="0.52" />
              <rect x="1106" y="236" width="3" height="4" fill="#FFD45E" opacity="0.28" />
              <rect x="1126" y="236" width="3" height="4" fill="#FFD45E" opacity="0.52" />
              <rect x="1106" y="248" width="3" height="4" fill="#FFD45E" opacity="0.54" />
              <rect x="1136" y="248" width="3" height="4" fill="#FFD45E" opacity="0.40" />
              <rect x="1096" y="260" width="3" height="4" fill="#FFD45E" opacity="0.70" />
              <rect x="1106" y="260" width="3" height="4" fill="#FFD45E" opacity="0.58" />
              <rect x="1126" y="272" width="3" height="4" fill="#FFD45E" opacity="0.26" />
              <rect x="1136" y="284" width="3" height="4" fill="#FFD45E" opacity="0.49" />
              <rect x="1154" y="180" width="34" height="150" fill="#16343A" />
              <rect x="1160" y="200" width="3" height="4" fill="#FFD45E" opacity="0.59" />
              <rect x="1170" y="224" width="3" height="4" fill="#FFD45E" opacity="0.30" />
              <rect x="1180" y="224" width="3" height="4" fill="#FFD45E" opacity="0.51" />
              <rect x="1180" y="236" width="3" height="4" fill="#FFD45E" opacity="0.27" />
              <rect x="1160" y="248" width="3" height="4" fill="#FFD45E" opacity="0.61" />
              <rect x="1180" y="260" width="3" height="4" fill="#FFD45E" opacity="0.41" />
              <rect x="1160" y="272" width="3" height="4" fill="#FFD45E" opacity="0.33" />
              <rect x="1170" y="272" width="3" height="4" fill="#FFD45E" opacity="0.42" />
              <rect x="1170" y="296" width="3" height="4" fill="#FFD45E" opacity="0.66" />
              <rect x="1200" y="240" width="40" height="90" fill="#16343A" />
              <rect x="1206" y="260" width="3" height="4" fill="#FFD45E" opacity="0.60" />
              <rect x="1226" y="272" width="3" height="4" fill="#FFD45E" opacity="0.35" />
              <rect x="1206" y="296" width="3" height="4" fill="#FFD45E" opacity="0.36" />
              <rect x="1240" y="200" width="70" height="130" fill="#16343A" />
              <rect x="1246" y="208" width="3" height="4" fill="#FFD45E" opacity="0.63" />
              <rect x="1256" y="208" width="3" height="4" fill="#FFD45E" opacity="0.52" />
              <rect x="1296" y="220" width="3" height="4" fill="#FFD45E" opacity="0.53" />
              <rect x="1296" y="232" width="3" height="4" fill="#FFD45E" opacity="0.46" />
              <rect x="1246" y="244" width="3" height="4" fill="#FFD45E" opacity="0.31" />
              <rect x="1266" y="244" width="3" height="4" fill="#FFD45E" opacity="0.45" />
              <rect x="1286" y="244" width="3" height="4" fill="#FFD45E" opacity="0.54" />
              <rect x="1296" y="244" width="3" height="4" fill="#FFD45E" opacity="0.58" />
              <rect x="1266" y="256" width="3" height="4" fill="#FFD45E" opacity="0.48" />
              <rect x="1296" y="256" width="3" height="4" fill="#FFD45E" opacity="0.64" />
              <rect x="1276" y="268" width="3" height="4" fill="#FFD45E" opacity="0.69" />
              <rect x="1256" y="280" width="3" height="4" fill="#FFD45E" opacity="0.60" />
              <rect x="1276" y="280" width="3" height="4" fill="#FFD45E" opacity="0.41" />
              <rect x="1296" y="280" width="3" height="4" fill="#FFD45E" opacity="0.65" />
              <rect x="1266" y="292" width="3" height="4" fill="#FFD45E" opacity="0.48" />
              <rect x="1286" y="292" width="3" height="4" fill="#FFD45E" opacity="0.37" />
              <rect x="1316" y="240" width="58" height="90" fill="#16343A" />
              <rect x="1322" y="248" width="3" height="4" fill="#FFD45E" opacity="0.43" />
              <rect x="1352" y="260" width="3" height="4" fill="#FFD45E" opacity="0.64" />
              <rect x="1332" y="296" width="3" height="4" fill="#FFD45E" opacity="0.40" />
              <rect x="1342" y="296" width="3" height="4" fill="#FFD45E" opacity="0.35" />
              <rect x="1380" y="180" width="70" height="150" fill="#16343A" />
              <rect x="1386" y="212" width="3" height="4" fill="#FFD45E" opacity="0.47" />
              <rect x="1406" y="212" width="3" height="4" fill="#FFD45E" opacity="0.27" />
              <rect x="1416" y="224" width="3" height="4" fill="#FFD45E" opacity="0.41" />
              <rect x="1436" y="224" width="3" height="4" fill="#FFD45E" opacity="0.26" />
              <rect x="1416" y="236" width="3" height="4" fill="#FFD45E" opacity="0.32" />
              <rect x="1406" y="248" width="3" height="4" fill="#FFD45E" opacity="0.62" />
              <rect x="1416" y="260" width="3" height="4" fill="#FFD45E" opacity="0.25" />
              <rect x="1426" y="260" width="3" height="4" fill="#FFD45E" opacity="0.26" />
              <rect x="1436" y="260" width="3" height="4" fill="#FFD45E" opacity="0.32" />
              <rect x="1396" y="272" width="3" height="4" fill="#FFD45E" opacity="0.53" />
              <rect x="1416" y="272" width="3" height="4" fill="#FFD45E" opacity="0.44" />
              <rect x="1426" y="284" width="3" height="4" fill="#FFD45E" opacity="0.53" />
            </g>
            <path d="M0 300 C120 270 240 288 360 276 S620 262 760 280 S1040 266 1180 278 S1360 270 1440 282 V340 H0Z" fill="#123036" />
            <rect x="27" y="304" width="6" height="28" fill="#2A2018" />
            <circle cx="30" cy="288.4" r="26" fill="#173A31" />
            <circle cx="17.0" cy="298.8" r="18.2" fill="#1B4238" />
            <circle cx="41.7" cy="296.2" r="18.72" fill="#14352C" />
            <circle cx="24.8" cy="278" r="9.1" fill="#25503F" opacity=".6" />
            <rect x="497" y="304" width="6" height="28" fill="#2A2018" />
            <circle cx="500" cy="289.6" r="24" fill="#173A31" />
            <circle cx="488.0" cy="299.2" r="16.799999999999997" fill="#1B4238" />
            <circle cx="510.8" cy="296.8" r="17.28" fill="#14352C" />
            <circle cx="495.2" cy="280" r="8.399999999999999" fill="#25503F" opacity=".6" />
            <rect x="1039" y="304" width="6" height="28" fill="#2A2018" />
            <circle cx="1042" cy="290.8" r="22" fill="#173A31" />
            <circle cx="1031.0" cy="299.6" r="15.399999999999999" fill="#1B4238" />
            <circle cx="1051.9" cy="297.4" r="15.84" fill="#14352C" />
            <circle cx="1037.6" cy="282" r="7.699999999999999" fill="#25503F" opacity=".6" />
            <g className="lp-sh lp-sh0">
              <rect x="66" y="150" width="56" height="180" fill="#2B5454" />
              <path d="M56 152L94 70L132 152Z" fill="#183A3D" />
              <path d="M94 70v-12" stroke="#183A3D" strokeWidth="3" />
              <circle cx="94" cy="56" r="3" fill="#FFD45E" />
              <rect x="120" y="180" width="212" height="150" fill="#2E5A5A" />
              <path d="M108 182L226 104L344 182Z" fill="#183A3D" />
              <path d="M100 186L226 100L352 186" fill="none" stroke="#10292B" strokeWidth="7" strokeLinejoin="round" strokeLinecap="round" />
              <circle cx="130" cy="189" r="5" fill="none" stroke="#E8E2D6" strokeWidth="1.5" opacity=".55" />
              <circle cx="144" cy="189" r="5" fill="none" stroke="#E8E2D6" strokeWidth="1.5" opacity=".55" />
              <circle cx="158" cy="189" r="5" fill="none" stroke="#E8E2D6" strokeWidth="1.5" opacity=".55" />
              <circle cx="172" cy="189" r="5" fill="none" stroke="#E8E2D6" strokeWidth="1.5" opacity=".55" />
              <circle cx="186" cy="189" r="5" fill="none" stroke="#E8E2D6" strokeWidth="1.5" opacity=".55" />
              <circle cx="200" cy="189" r="5" fill="none" stroke="#E8E2D6" strokeWidth="1.5" opacity=".55" />
              <circle cx="214" cy="189" r="5" fill="none" stroke="#E8E2D6" strokeWidth="1.5" opacity=".55" />
              <circle cx="228" cy="189" r="5" fill="none" stroke="#E8E2D6" strokeWidth="1.5" opacity=".55" />
              <circle cx="242" cy="189" r="5" fill="none" stroke="#E8E2D6" strokeWidth="1.5" opacity=".55" />
              <circle cx="256" cy="189" r="5" fill="none" stroke="#E8E2D6" strokeWidth="1.5" opacity=".55" />
              <circle cx="270" cy="189" r="5" fill="none" stroke="#E8E2D6" strokeWidth="1.5" opacity=".55" />
              <circle cx="284" cy="189" r="5" fill="none" stroke="#E8E2D6" strokeWidth="1.5" opacity=".55" />
              <circle cx="298" cy="189" r="5" fill="none" stroke="#E8E2D6" strokeWidth="1.5" opacity=".55" />
              <circle cx="312" cy="189" r="5" fill="none" stroke="#E8E2D6" strokeWidth="1.5" opacity=".55" />
              <circle cx="326" cy="189" r="5" fill="none" stroke="#E8E2D6" strokeWidth="1.5" opacity=".55" />
              <path d="M108 182 L226 104 L344 182" fill="none" stroke="#E8E2D6" strokeWidth="1.5" opacity=".25" />
              <rect x="66" y="210" width="56" height="4" fill="#E8E2D6" opacity=".5" />
              <rect x="66" y="286" width="56" height="4" fill="#E8E2D6" opacity=".5" />
              <rect x="76" y="157" width="36" height="46" rx="2" fill="#E8E2D6" />
              <rect x="73" y="154" width="42" height="52" rx="6" fill="#FFD45E" opacity=".45" filter="url(#stBlur)" className="lp-stw" style={{ animationDelay: "0.07s" }} />
              <g className="lp-stw" style={{ animationDelay: "0.07s" }}>
                <rect x="79" y="160" width="30" height="40" fill="url(#stLit)" />
                <path d="M79 160h7.8q-2.4 20.0 0 40.0h-7.8z" fill="rgba(196,110,52,.6)" />
                <path d="M109 160h-7.8q2.4 20.0 0 40.0h7.8z" fill="rgba(196,110,52,.6)" />
              </g>
              <path d="M94.0 160v40M79 180.0h30" stroke="#E8E2D6" strokeWidth="2" />
              <rect x="76" y="233" width="36" height="46" rx="2" fill="#E8E2D6" />
              <rect x="73" y="230" width="42" height="52" rx="6" fill="#FFD45E" opacity=".45" filter="url(#stBlur)" className="lp-stw" style={{ animationDelay: "0.14s" }} />
              <g className="lp-stw" style={{ animationDelay: "0.14s" }}>
                <rect x="79" y="236" width="30" height="40" fill="url(#stLit)" />
              </g>
              <path d="M94.0 236v40M79 256.0h30" stroke="#E8E2D6" strokeWidth="2" />
              <circle cx="226" cy="150" r="16" fill="#E8E2D6" />
              <circle cx="226" cy="150" r="12" fill="url(#stLit)" className="lp-stw" />
              <path d="M226 138v24M214 150h24" stroke="#E8E2D6" strokeWidth="2" />
              <rect x="137" y="199" width="36" height="42" rx="2" fill="#E8E2D6" />
              <rect x="134" y="196" width="42" height="48" rx="6" fill="#FFD45E" opacity=".45" filter="url(#stBlur)" className="lp-stw" style={{ animationDelay: "0.21s" }} />
              <g className="lp-stw" style={{ animationDelay: "0.21s" }}>
                <rect x="140" y="202" width="30" height="36" fill="url(#stLit)" />
                <rect x="158.6" y="229.36" width="6.0" height="8.64" fill="rgba(110,60,15,.6)" />
                <ellipse cx="159.8" cy="225.76" rx="3.0" ry="5.040000000000001" fill="rgba(60,90,30,.55)" />
                <ellipse cx="164.0" cy="224.32" rx="2.6999999999999997" ry="5.76" fill="rgba(60,90,30,.5)" />
              </g>
              <path d="M155.0 202v36M140 220.0h30" stroke="#E8E2D6" strokeWidth="2" />
              <rect x="181" y="199" width="36" height="42" rx="2" fill="#E8E2D6" />
              <rect x="178" y="196" width="42" height="48" rx="6" fill="#FFD45E" opacity=".45" filter="url(#stBlur)" className="lp-stw" style={{ animationDelay: "0.28s" }} />
              <g className="lp-stw" style={{ animationDelay: "0.28s" }}>
                <rect x="184" y="202" width="30" height="36" fill="url(#stLit)" />
                <path d="M188.5 217.1h7.8l-1.5 -5.0h-4.8z" fill="rgba(110,60,15,.55)" />
                <rect x="192.1" y="217.12" width="1.5" height="20.88" fill="rgba(110,60,15,.55)" />
              </g>
              <path d="M199.0 202v36M184 220.0h30" stroke="#E8E2D6" strokeWidth="2" />
              <rect x="235" y="199" width="36" height="42" rx="2" fill="#E8E2D6" />
              <rect x="232" y="196" width="42" height="48" rx="6" fill="#FFD45E" opacity=".45" filter="url(#stBlur)" className="lp-stw" style={{ animationDelay: "0.35s" }} />
              <g className="lp-stw" style={{ animationDelay: "0.35s" }}>
                <rect x="238" y="202" width="30" height="36" fill="url(#stLit)" />
                <path d="M238 202h7.8q-2.4 18.0 0 36.0h-7.8z" fill="rgba(196,110,52,.6)" />
                <path d="M268 202h-7.8q2.4 18.0 0 36.0h7.8z" fill="rgba(196,110,52,.6)" />
              </g>
              <path d="M253.0 202v36M238 220.0h30" stroke="#E8E2D6" strokeWidth="2" />
              <rect x="279" y="199" width="36" height="42" rx="2" fill="#E8E2D6" />
              <rect x="276" y="196" width="42" height="48" rx="6" fill="#FFD45E" opacity=".45" filter="url(#stBlur)" className="lp-stw" style={{ animationDelay: "0.42s" }} />
              <g className="lp-stw" style={{ animationDelay: "0.42s" }}>
                <rect x="282" y="202" width="30" height="36" fill="url(#stLit)" />
                <circle cx="292.8" cy="220.0" r="3.5999999999999996" fill="rgba(110,60,15,.55)" />
                <path d="M285.0 238.0C285.0 225.8 300.6 225.8 300.6 238.0Z" fill="rgba(110,60,15,.55)" />
              </g>
              <path d="M297.0 202v36M282 220.0h30" stroke="#E8E2D6" strokeWidth="2" />
              <rect x="116" y="252" width="220" height="7" fill="#183A3D" />
              <rect x="116" y="259" width="220" height="3" fill="#E8E2D6" opacity=".6" />
              <rect x="120" y="262" width="5" height="68" fill="#E8E2D6" opacity=".8" />
              <rect x="222" y="262" width="5" height="68" fill="#E8E2D6" opacity=".8" />
              <rect x="330" y="262" width="5" height="68" fill="#E8E2D6" opacity=".8" />
              <rect x="137" y="269" width="36" height="42" rx="2" fill="#E8E2D6" />
              <rect x="134" y="266" width="42" height="48" rx="6" fill="#FFD45E" opacity=".45" filter="url(#stBlur)" className="lp-stw" style={{ animationDelay: "0.49s" }} />
              <g className="lp-stw" style={{ animationDelay: "0.49s" }}>
                <rect x="140" y="272" width="30" height="36" fill="url(#stLit)" />
              </g>
              <path d="M155.0 272v36M140 290.0h30" stroke="#E8E2D6" strokeWidth="2" />
              <rect x="181" y="269" width="36" height="42" rx="2" fill="#E8E2D6" />
              <rect x="178" y="266" width="42" height="48" rx="6" fill="#FFD45E" opacity=".45" filter="url(#stBlur)" className="lp-stw" style={{ animationDelay: "0.56s" }} />
              <g className="lp-stw" style={{ animationDelay: "0.56s" }}>
                <rect x="184" y="272" width="30" height="36" fill="url(#stLit)" />
                <circle cx="194.8" cy="290.0" r="3.5999999999999996" fill="rgba(110,60,15,.55)" />
                <path d="M187.0 308.0C187.0 295.8 202.6 295.8 202.6 308.0Z" fill="rgba(110,60,15,.55)" />
              </g>
              <path d="M199.0 272v36M184 290.0h30" stroke="#E8E2D6" strokeWidth="2" />
              <rect x="279" y="269" width="36" height="42" rx="2" fill="#E8E2D6" />
              <rect x="276" y="266" width="42" height="48" rx="6" fill="#FFD45E" opacity=".45" filter="url(#stBlur)" className="lp-stw" style={{ animationDelay: "0.63s" }} />
              <g className="lp-stw" style={{ animationDelay: "0.63s" }}>
                <rect x="282" y="272" width="30" height="36" fill="url(#stLit)" />
                <path d="M282 272h7.8q-2.4 18.0 0 36.0h-7.8z" fill="rgba(196,110,52,.6)" />
                <path d="M312 272h-7.8q2.4 18.0 0 36.0h7.8z" fill="rgba(196,110,52,.6)" />
              </g>
              <path d="M297.0 272v36M282 290.0h30" stroke="#E8E2D6" strokeWidth="2" />
              <circle cx="245.0" cy="284" r="16" fill="url(#stBulb)" />
              <rect x="229" y="287" width="32" height="43" rx="3" fill="#1A1310" />
              <rect x="232" y="290" width="26" height="40" rx="2" fill="#4B3423" />
              <circle cx="252" cy="310.0" r="1.6" fill="#FFD45E" />
              <rect x="237" y="296" width="16" height="9" rx="1" fill="#FFD45E" opacity=".75" />
              <circle cx="245.0" cy="284" r="2.4" fill="#FFF2C4" />
              <rect x="226" y="324" width="38" height="3" fill="#55463A" />
              <rect x="222" y="327" width="46" height="3" fill="#463A30" />
              <rect x="124" y="312" width="4" height="18" rx="2" fill="#E8E2D6" opacity=".75" />
              <rect x="133" y="312" width="4" height="18" rx="2" fill="#E8E2D6" opacity=".75" />
              <rect x="142" y="312" width="4" height="18" rx="2" fill="#E8E2D6" opacity=".75" />
              <rect x="151" y="312" width="4" height="18" rx="2" fill="#E8E2D6" opacity=".75" />
              <rect x="160" y="312" width="4" height="18" rx="2" fill="#E8E2D6" opacity=".75" />
              <rect x="169" y="312" width="4" height="18" rx="2" fill="#E8E2D6" opacity=".75" />
              <rect x="178" y="312" width="4" height="18" rx="2" fill="#E8E2D6" opacity=".75" />
              <rect x="187" y="312" width="4" height="18" rx="2" fill="#E8E2D6" opacity=".75" />
              <rect x="196" y="312" width="4" height="18" rx="2" fill="#E8E2D6" opacity=".75" />
              <rect x="205" y="312" width="4" height="18" rx="2" fill="#E8E2D6" opacity=".75" />
              <rect x="214" y="312" width="4" height="18" rx="2" fill="#E8E2D6" opacity=".75" />
              <rect x="122" y="318" width="100" height="3" fill="#E8E2D6" opacity=".75" />
            </g>
            <g className="lp-sh lp-sh1">
              <rect x="362" y="170" width="110" height="160" fill="#3A4F63" />
              <rect x="356" y="158" width="122" height="14" fill="#22313F" />
              <rect x="352" y="154" width="130" height="6" rx="2" fill="#1A2531" />
              <rect x="362" y="178" width="110" height="1" fill="rgba(255,255,255,.05)" />
              <rect x="362" y="186" width="110" height="1" fill="rgba(255,255,255,.05)" />
              <rect x="362" y="194" width="110" height="1" fill="rgba(255,255,255,.05)" />
              <rect x="362" y="202" width="110" height="1" fill="rgba(255,255,255,.05)" />
              <rect x="362" y="210" width="110" height="1" fill="rgba(255,255,255,.05)" />
              <rect x="362" y="218" width="110" height="1" fill="rgba(255,255,255,.05)" />
              <rect x="362" y="226" width="110" height="1" fill="rgba(255,255,255,.05)" />
              <rect x="362" y="234" width="110" height="1" fill="rgba(255,255,255,.05)" />
              <rect x="362" y="242" width="110" height="1" fill="rgba(255,255,255,.05)" />
              <rect x="362" y="250" width="110" height="1" fill="rgba(255,255,255,.05)" />
              <rect x="362" y="258" width="110" height="1" fill="rgba(255,255,255,.05)" />
              <rect x="362" y="266" width="110" height="1" fill="rgba(255,255,255,.05)" />
              <rect x="362" y="274" width="110" height="1" fill="rgba(255,255,255,.05)" />
              <rect x="362" y="282" width="110" height="1" fill="rgba(255,255,255,.05)" />
              <rect x="362" y="290" width="110" height="1" fill="rgba(255,255,255,.05)" />
              <rect x="362" y="298" width="110" height="1" fill="rgba(255,255,255,.05)" />
              <rect x="362" y="306" width="110" height="1" fill="rgba(255,255,255,.05)" />
              <rect x="362" y="314" width="110" height="1" fill="rgba(255,255,255,.05)" />
              <rect x="362" y="322" width="110" height="1" fill="rgba(255,255,255,.05)" />
              <rect x="375" y="185" width="34" height="44" rx="2" fill="#DCE3EA" />
              <rect x="372" y="182" width="40" height="50" rx="6" fill="#FFD45E" opacity=".45" filter="url(#stBlur)" className="lp-stw" style={{ animationDelay: "0.70s" }} />
              <g className="lp-stw" style={{ animationDelay: "0.70s" }}>
                <rect x="378" y="188" width="28" height="38" fill="url(#stLit)" />
              </g>
              <path d="M392.0 188v38M378 207.0h28" stroke="#DCE3EA" strokeWidth="2" />
              <rect x="421" y="185" width="34" height="44" rx="2" fill="#DCE3EA" />
              <rect x="418" y="182" width="40" height="50" rx="6" fill="#FFD45E" opacity=".45" filter="url(#stBlur)" className="lp-stw" style={{ animationDelay: "0.77s" }} />
              <g className="lp-stw" style={{ animationDelay: "0.77s" }}>
                <rect x="424" y="188" width="28" height="38" fill="url(#stLit)" />
                <rect x="441.36" y="216.88" width="5.6000000000000005" height="9.12" fill="rgba(110,60,15,.6)" />
                <ellipse cx="442.48" cy="213.08" rx="2.8000000000000003" ry="5.32" fill="rgba(60,90,30,.55)" />
                <ellipse cx="446.4" cy="211.56" rx="2.52" ry="6.08" fill="rgba(60,90,30,.5)" />
              </g>
              <path d="M438.0 188v38M424 207.0h28" stroke="#DCE3EA" strokeWidth="2" />
              <path d="M366 256h82l6 8v58h-94v-58z" fill="#33465A" />
              <rect x="362" y="252" width="92" height="6" fill="#22313F" />
              <rect x="371" y="267" width="34" height="44" rx="2" fill="#DCE3EA" />
              <rect x="368" y="264" width="40" height="50" rx="6" fill="#FFD45E" opacity=".45" filter="url(#stBlur)" className="lp-stw" style={{ animationDelay: "0.84s" }} />
              <g className="lp-stw" style={{ animationDelay: "0.84s" }}>
                <rect x="374" y="270" width="28" height="38" fill="url(#stLit)" />
                <path d="M378.2 286.0h7.3l-1.4 -5.3h-4.5z" fill="rgba(110,60,15,.55)" />
                <rect x="381.56" y="285.96" width="1.5" height="22.04" fill="rgba(110,60,15,.55)" />
              </g>
              <path d="M388.0 270v38M374 289.0h28" stroke="#DCE3EA" strokeWidth="2" />
              <rect x="407" y="267" width="34" height="44" rx="2" fill="#DCE3EA" />
              <rect x="404" y="264" width="40" height="50" rx="6" fill="#FFD45E" opacity=".45" filter="url(#stBlur)" className="lp-stw" style={{ animationDelay: "0.91s" }} />
              <g className="lp-stw" style={{ animationDelay: "0.91s" }}>
                <rect x="410" y="270" width="28" height="38" fill="url(#stLit)" />
                <path d="M410 270h7.3q-2.2 19.0 0 38.0h-7.3z" fill="rgba(196,110,52,.6)" />
                <path d="M438 270h-7.3q2.2 19.0 0 38.0h7.3z" fill="rgba(196,110,52,.6)" />
              </g>
              <path d="M424.0 270v38M410 289.0h28" stroke="#DCE3EA" strokeWidth="2" />
              <circle cx="459.0" cy="284" r="16" fill="url(#stBulb)" />
              <rect x="447" y="287" width="24" height="43" rx="3" fill="#1A1310" />
              <rect x="450" y="290" width="18" height="40" rx="2" fill="#7A2E2E" />
              <circle cx="462" cy="310.0" r="1.6" fill="#FFD45E" />
              <rect x="455" y="296" width="8" height="9" rx="1" fill="#FFD45E" opacity=".75" />
              <circle cx="459.0" cy="284" r="2.4" fill="#FFF2C4" />
              <rect x="444" y="324" width="30" height="3" fill="#55463A" />
              <rect x="440" y="327" width="38" height="3" fill="#463A30" />
            </g>
            <g className="lp-sh lp-sh2">
              <rect x="532" y="138" width="228" height="192" fill="#5B4B3A" />
              <rect x="532" y="138" width="228" height="192" fill="url(#stBrick)" />
              <path d="M522 140L566 98H726L770 140Z" fill="#33281D" />
              <rect x="596" y="76" width="18" height="30" fill="#4A2E22" />
              <rect x="690" y="80" width="16" height="26" fill="#4A2E22" />
              <rect x="528" y="136" width="236" height="5" fill="#D9CBB0" opacity=".7" />
              <rect x="532" y="200" width="228" height="3" fill="#D9CBB0" opacity=".35" />
              <rect x="532" y="258" width="228" height="3" fill="#D9CBB0" opacity=".35" />
              <rect x="547" y="151" width="34" height="42" rx="2" fill="#D9CBB0" />
              <rect x="544" y="148" width="40" height="48" rx="6" fill="#FFD45E" opacity=".45" filter="url(#stBlur)" className="lp-stw" style={{ animationDelay: "0.98s" }} />
              <g className="lp-stw" style={{ animationDelay: "0.98s" }}>
                <rect x="550" y="154" width="28" height="36" fill="url(#stLit)" />
                <circle cx="560.08" cy="172.0" r="3.36" fill="rgba(110,60,15,.55)" />
                <path d="M552.8 190.0C552.8 177.8 567.4 177.8 567.4 190.0Z" fill="rgba(110,60,15,.55)" />
              </g>
              <path d="M564.0 154v36M550 172.0h28" stroke="#D9CBB0" strokeWidth="2" />
              <rect x="595" y="151" width="34" height="42" rx="2" fill="#D9CBB0" />
              <rect x="592" y="148" width="40" height="48" rx="6" fill="#FFD45E" opacity=".45" filter="url(#stBlur)" className="lp-stw" style={{ animationDelay: "1.05s" }} />
              <g className="lp-stw" style={{ animationDelay: "1.05s" }}>
                <rect x="598" y="154" width="28" height="36" fill="url(#stLit)" />
              </g>
              <path d="M612.0 154v36M598 172.0h28" stroke="#D9CBB0" strokeWidth="2" />
              <rect x="673" y="151" width="34" height="42" rx="2" fill="#D9CBB0" />
              <rect x="670" y="148" width="40" height="48" rx="6" fill="#FFD45E" opacity=".45" filter="url(#stBlur)" className="lp-stw" style={{ animationDelay: "1.12s" }} />
              <g className="lp-stw" style={{ animationDelay: "1.12s" }}>
                <rect x="676" y="154" width="28" height="36" fill="url(#stLit)" />
                <circle cx="686.08" cy="172.0" r="3.36" fill="rgba(110,60,15,.55)" />
                <path d="M678.8 190.0C678.8 177.8 693.4 177.8 693.4 190.0Z" fill="rgba(110,60,15,.55)" />
              </g>
              <path d="M690.0 154v36M676 172.0h28" stroke="#D9CBB0" strokeWidth="2" />
              <rect x="721" y="151" width="34" height="42" rx="2" fill="#D9CBB0" />
              <rect x="718" y="148" width="40" height="48" rx="6" fill="#FFD45E" opacity=".45" filter="url(#stBlur)" className="lp-stw" style={{ animationDelay: "1.19s" }} />
              <g className="lp-stw" style={{ animationDelay: "1.19s" }}>
                <rect x="724" y="154" width="28" height="36" fill="url(#stLit)" />
                <path d="M724 154h7.3q-2.2 18.0 0 36.0h-7.3z" fill="rgba(196,110,52,.6)" />
                <path d="M752 154h-7.3q2.2 18.0 0 36.0h7.3z" fill="rgba(196,110,52,.6)" />
              </g>
              <path d="M738.0 154v36M724 172.0h28" stroke="#D9CBB0" strokeWidth="2" />
              <rect x="547" y="209" width="34" height="42" rx="2" fill="#D9CBB0" />
              <rect x="544" y="206" width="40" height="48" rx="6" fill="#FFD45E" opacity=".45" filter="url(#stBlur)" className="lp-stw" style={{ animationDelay: "1.26s" }} />
              <g className="lp-stw" style={{ animationDelay: "1.26s" }}>
                <rect x="550" y="212" width="28" height="36" fill="url(#stLit)" />
              </g>
              <path d="M564.0 212v36M550 230.0h28" stroke="#D9CBB0" strokeWidth="2" />
              <rect x="595" y="209" width="34" height="42" rx="2" fill="#D9CBB0" />
              <rect x="592" y="206" width="40" height="48" rx="6" fill="#FFD45E" opacity=".45" filter="url(#stBlur)" className="lp-stw" style={{ animationDelay: "1.33s" }} />
              <g className="lp-stw" style={{ animationDelay: "1.33s" }}>
                <rect x="598" y="212" width="28" height="36" fill="url(#stLit)" />
                <rect x="615.36" y="239.36" width="5.6000000000000005" height="8.64" fill="rgba(110,60,15,.6)" />
                <ellipse cx="616.48" cy="235.76" rx="2.8000000000000003" ry="5.040000000000001" fill="rgba(60,90,30,.55)" />
                <ellipse cx="620.4" cy="234.32" rx="2.52" ry="5.76" fill="rgba(60,90,30,.5)" />
              </g>
              <path d="M612.0 212v36M598 230.0h28" stroke="#D9CBB0" strokeWidth="2" />
              <circle cx="626" cy="212" r="7" fill="#E5484D" stroke="#fff" strokeWidth="2" />
              <text x="626" y="215.5" textAnchor="middle" fontSize="9" fontWeight="800" fill="#fff" style={{ fontFamily: "var(--font-body), sans-serif" }}>{"!"}
              </text>
              <rect x="673" y="209" width="34" height="42" rx="2" fill="#D9CBB0" />
              <rect x="670" y="206" width="40" height="48" rx="6" fill="#FFD45E" opacity=".45" filter="url(#stBlur)" className="lp-stw" style={{ animationDelay: "1.40s" }} />
              <g className="lp-stw" style={{ animationDelay: "1.40s" }}>
                <rect x="676" y="212" width="28" height="36" fill="url(#stLit)" />
                <path d="M680.2 227.1h7.3l-1.4 -5.0h-4.5z" fill="rgba(110,60,15,.55)" />
                <rect x="683.56" y="227.12" width="1.5" height="20.88" fill="rgba(110,60,15,.55)" />
              </g>
              <path d="M690.0 212v36M676 230.0h28" stroke="#D9CBB0" strokeWidth="2" />
              <rect x="721" y="209" width="34" height="42" rx="2" fill="#D9CBB0" />
              <rect x="718" y="206" width="40" height="48" rx="6" fill="#FFD45E" opacity=".45" filter="url(#stBlur)" className="lp-stw" style={{ animationDelay: "1.47s" }} />
              <g className="lp-stw" style={{ animationDelay: "1.47s" }}>
                <rect x="724" y="212" width="28" height="36" fill="url(#stLit)" />
                <path d="M724 212h7.3q-2.2 18.0 0 36.0h-7.3z" fill="rgba(196,110,52,.6)" />
                <path d="M752 212h-7.3q2.2 18.0 0 36.0h7.3z" fill="rgba(196,110,52,.6)" />
              </g>
              <path d="M738.0 212v36M724 230.0h28" stroke="#D9CBB0" strokeWidth="2" />
              <rect x="547" y="269" width="34" height="42" rx="2" fill="#D9CBB0" />
              <rect x="544" y="266" width="40" height="48" rx="6" fill="#FFD45E" opacity=".45" filter="url(#stBlur)" className="lp-stw" style={{ animationDelay: "1.54s" }} />
              <g className="lp-stw" style={{ animationDelay: "1.54s" }}>
                <rect x="550" y="272" width="28" height="36" fill="url(#stLit)" />
                <circle cx="560.08" cy="290.0" r="3.36" fill="rgba(110,60,15,.55)" />
                <path d="M552.8 308.0C552.8 295.8 567.4 295.8 567.4 308.0Z" fill="rgba(110,60,15,.55)" />
              </g>
              <path d="M564.0 272v36M550 290.0h28" stroke="#D9CBB0" strokeWidth="2" />
              <rect x="595" y="269" width="34" height="42" rx="2" fill="#D9CBB0" />
              <rect x="592" y="266" width="40" height="48" rx="6" fill="#FFD45E" opacity=".45" filter="url(#stBlur)" className="lp-stw" style={{ animationDelay: "1.61s" }} />
              <g className="lp-stw" style={{ animationDelay: "1.61s" }}>
                <rect x="598" y="272" width="28" height="36" fill="url(#stLit)" />
              </g>
              <path d="M612.0 272v36M598 290.0h28" stroke="#D9CBB0" strokeWidth="2" />
              <rect x="673" y="269" width="34" height="42" rx="2" fill="#D9CBB0" />
              <rect x="670" y="266" width="40" height="48" rx="6" fill="#FFD45E" opacity=".45" filter="url(#stBlur)" className="lp-stw" style={{ animationDelay: "1.68s" }} />
              <g className="lp-stw" style={{ animationDelay: "1.68s" }}>
                <rect x="676" y="272" width="28" height="36" fill="url(#stLit)" />
                <circle cx="686.08" cy="290.0" r="3.36" fill="rgba(110,60,15,.55)" />
                <path d="M678.8 308.0C678.8 295.8 693.4 295.8 693.4 308.0Z" fill="rgba(110,60,15,.55)" />
              </g>
              <path d="M690.0 272v36M676 290.0h28" stroke="#D9CBB0" strokeWidth="2" />
              <rect x="721" y="269" width="34" height="42" rx="2" fill="#D9CBB0" />
              <rect x="724" y="272" width="28" height="36" fill="#4FD1A1" fillOpacity=".15" className="lp-stOpen" />
              <rect x="725.5" y="273.5" width="25" height="33" fill="none" stroke="#4FD1A1" strokeWidth="2" strokeDasharray="4 3" />
              <path d="M738.0 272v36M724 290.0h28" stroke="#D9CBB0" strokeWidth="2" />
              <rect x="630" y="264" width="34" height="6" fill="#D9CBB0" />
              <circle cx="647.0" cy="284" r="16" fill="url(#stBulb)" />
              <rect x="631" y="287" width="32" height="43" rx="3" fill="#1A1310" />
              <rect x="634" y="290" width="26" height="40" rx="2" fill="#2E4A3A" />
              <circle cx="654" cy="310.0" r="1.6" fill="#FFD45E" />
              <rect x="639" y="296" width="16" height="9" rx="1" fill="#FFD45E" opacity=".75" />
              <circle cx="647.0" cy="284" r="2.4" fill="#FFF2C4" />
              <rect x="628" y="324" width="38" height="3" fill="#55463A" />
              <rect x="624" y="327" width="46" height="3" fill="#463A30" />
            </g>
            <g className="lp-sh lp-sh3">
              <rect x="804" y="188" width="204" height="142" fill="#2F4F46" />
              <rect x="804" y="196" width="204" height="1" fill="rgba(0,0,0,.14)" />
              <rect x="804" y="203" width="204" height="1" fill="rgba(0,0,0,.14)" />
              <rect x="804" y="210" width="204" height="1" fill="rgba(0,0,0,.14)" />
              <rect x="804" y="217" width="204" height="1" fill="rgba(0,0,0,.14)" />
              <rect x="804" y="224" width="204" height="1" fill="rgba(0,0,0,.14)" />
              <rect x="804" y="231" width="204" height="1" fill="rgba(0,0,0,.14)" />
              <rect x="804" y="238" width="204" height="1" fill="rgba(0,0,0,.14)" />
              <rect x="804" y="245" width="204" height="1" fill="rgba(0,0,0,.14)" />
              <rect x="804" y="252" width="204" height="1" fill="rgba(0,0,0,.14)" />
              <rect x="804" y="259" width="204" height="1" fill="rgba(0,0,0,.14)" />
              <rect x="804" y="266" width="204" height="1" fill="rgba(0,0,0,.14)" />
              <rect x="804" y="273" width="204" height="1" fill="rgba(0,0,0,.14)" />
              <rect x="804" y="280" width="204" height="1" fill="rgba(0,0,0,.14)" />
              <rect x="804" y="287" width="204" height="1" fill="rgba(0,0,0,.14)" />
              <rect x="804" y="294" width="204" height="1" fill="rgba(0,0,0,.14)" />
              <rect x="804" y="301" width="204" height="1" fill="rgba(0,0,0,.14)" />
              <rect x="804" y="308" width="204" height="1" fill="rgba(0,0,0,.14)" />
              <rect x="804" y="315" width="204" height="1" fill="rgba(0,0,0,.14)" />
              <rect x="804" y="322" width="204" height="1" fill="rgba(0,0,0,.14)" />
              <path d="M786 192L906 128L1026 192Z" fill="#1A302A" />
              <path d="M780 195L906 124L1032 195" fill="none" stroke="#0F201B" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
              <path d="M884 168h44v-12l-22 -12l-22 12z" fill="#2F4F46" />
              <rect x="891" y="147" width="30" height="22" rx="2" fill="#E9E1CF" />
              <rect x="894" y="150" width="24" height="16" fill="#132429" />
              <path d="M898 160l12.0 -8.0" stroke="rgba(255,255,255,.08)" strokeWidth="3" />
              <path d="M906.0 150v16M894 158.0h24" stroke="#E9E1CF" strokeWidth="2" />
              <rect x="817" y="201" width="34" height="40" rx="2" fill="#E9E1CF" />
              <rect x="814" y="198" width="40" height="46" rx="6" fill="#FFD45E" opacity=".45" filter="url(#stBlur)" className="lp-stw" style={{ animationDelay: "1.75s" }} />
              <g className="lp-stw" style={{ animationDelay: "1.75s" }}>
                <rect x="820" y="204" width="28" height="34" fill="url(#stLit)" />
              </g>
              <path d="M834.0 204v34M820 221.0h28" stroke="#E9E1CF" strokeWidth="2" />
              <rect x="859" y="201" width="34" height="40" rx="2" fill="#E9E1CF" />
              <rect x="856" y="198" width="40" height="46" rx="6" fill="#FFD45E" opacity=".45" filter="url(#stBlur)" className="lp-stw" style={{ animationDelay: "1.82s" }} />
              <g className="lp-stw" style={{ animationDelay: "1.82s" }}>
                <rect x="862" y="204" width="28" height="34" fill="url(#stLit)" />
                <rect x="879.36" y="229.84" width="5.6000000000000005" height="8.16" fill="rgba(110,60,15,.6)" />
                <ellipse cx="880.48" cy="226.44" rx="2.8000000000000003" ry="4.760000000000001" fill="rgba(60,90,30,.55)" />
                <ellipse cx="884.4" cy="225.07999999999998" rx="2.52" ry="5.44" fill="rgba(60,90,30,.5)" />
              </g>
              <path d="M876.0 204v34M862 221.0h28" stroke="#E9E1CF" strokeWidth="2" />
              <rect x="921" y="201" width="34" height="40" rx="2" fill="#E9E1CF" />
              <rect x="918" y="198" width="40" height="46" rx="6" fill="#FFD45E" opacity=".45" filter="url(#stBlur)" className="lp-stw" style={{ animationDelay: "1.89s" }} />
              <g className="lp-stw" style={{ animationDelay: "1.89s" }}>
                <rect x="924" y="204" width="28" height="34" fill="url(#stLit)" />
                <path d="M928.2 218.3h7.3l-1.4 -4.8h-4.5z" fill="rgba(110,60,15,.55)" />
                <rect x="931.56" y="218.28" width="1.5" height="19.72" fill="rgba(110,60,15,.55)" />
              </g>
              <path d="M938.0 204v34M924 221.0h28" stroke="#E9E1CF" strokeWidth="2" />
              <rect x="963" y="201" width="34" height="40" rx="2" fill="#E9E1CF" />
              <rect x="960" y="198" width="40" height="46" rx="6" fill="#FFD45E" opacity=".45" filter="url(#stBlur)" className="lp-stw" style={{ animationDelay: "1.96s" }} />
              <g className="lp-stw" style={{ animationDelay: "1.96s" }}>
                <rect x="966" y="204" width="28" height="34" fill="url(#stLit)" />
                <path d="M966 204h7.3q-2.2 17.0 0 34.0h-7.3z" fill="rgba(196,110,52,.6)" />
                <path d="M994 204h-7.3q2.2 17.0 0 34.0h7.3z" fill="rgba(196,110,52,.6)" />
              </g>
              <path d="M980.0 204v34M966 221.0h28" stroke="#E9E1CF" strokeWidth="2" />
              <path d="M796 252h220l-8 -10h-204z" fill="#1A302A" />
              <rect x="796" y="252" width="220" height="4" fill="#E9E1CF" opacity=".6" />
              <path d="M802 256h10l-2 74h-6z" fill="#E9E1CF" opacity=".85" />
              <path d="M902 256h10l-2 74h-6z" fill="#E9E1CF" opacity=".85" />
              <path d="M1000 256h10l-2 74h-6z" fill="#E9E1CF" opacity=".85" />
              <rect x="817" y="267" width="32" height="40" rx="2" fill="#E9E1CF" />
              <rect x="814" y="264" width="38" height="46" rx="6" fill="#FFD45E" opacity=".45" filter="url(#stBlur)" className="lp-stw" style={{ animationDelay: "2.03s" }} />
              <g className="lp-stw" style={{ animationDelay: "2.03s" }}>
                <rect x="820" y="270" width="26" height="34" fill="url(#stLit)" />
                <circle cx="829.36" cy="287.0" r="3.12" fill="rgba(110,60,15,.55)" />
                <path d="M822.6 304.0C822.6 292.4 836.1 292.4 836.1 304.0Z" fill="rgba(110,60,15,.55)" />
              </g>
              <path d="M833.0 270v34M820 287.0h26" stroke="#E9E1CF" strokeWidth="2" />
              <rect x="857" y="267" width="32" height="40" rx="2" fill="#E9E1CF" />
              <rect x="854" y="264" width="38" height="46" rx="6" fill="#FFD45E" opacity=".45" filter="url(#stBlur)" className="lp-stw" style={{ animationDelay: "2.10s" }} />
              <g className="lp-stw" style={{ animationDelay: "2.10s" }}>
                <rect x="860" y="270" width="26" height="34" fill="url(#stLit)" />
              </g>
              <path d="M873.0 270v34M860 287.0h26" stroke="#E9E1CF" strokeWidth="2" />
              <rect x="923" y="267" width="32" height="40" rx="2" fill="#E9E1CF" />
              <rect x="926" y="270" width="26" height="34" fill="#4FD1A1" fillOpacity=".15" className="lp-stOpen" />
              <rect x="927.5" y="271.5" width="23" height="31" fill="none" stroke="#4FD1A1" strokeWidth="2" strokeDasharray="4 3" />
              <path d="M939.0 270v34M926 287.0h26" stroke="#E9E1CF" strokeWidth="2" />
              <rect x="963" y="267" width="32" height="40" rx="2" fill="#E9E1CF" />
              <rect x="966" y="270" width="26" height="34" fill="#4FD1A1" fillOpacity=".15" className="lp-stOpen" />
              <rect x="967.5" y="271.5" width="23" height="31" fill="none" stroke="#4FD1A1" strokeWidth="2" strokeDasharray="4 3" />
              <path d="M979.0 270v34M966 287.0h26" stroke="#E9E1CF" strokeWidth="2" />
              <circle cx="906.0" cy="286" r="16" fill="url(#stBulb)" />
              <rect x="891" y="289" width="30" height="41" rx="3" fill="#1A1310" />
              <rect x="894" y="292" width="24" height="38" rx="2" fill="#6B3F2E" />
              <circle cx="912" cy="311.0" r="1.6" fill="#FFD45E" />
              <rect x="899" y="298" width="14" height="9" rx="1" fill="#FFD45E" opacity=".75" />
              <circle cx="906.0" cy="286" r="2.4" fill="#FFF2C4" />
              <rect x="888" y="324" width="36" height="3" fill="#55463A" />
              <rect x="884" y="327" width="44" height="3" fill="#463A30" />
              <rect x="808" y="314" width="4" height="16" rx="2" fill="#E9E1CF" opacity=".7" />
              <rect x="817" y="314" width="4" height="16" rx="2" fill="#E9E1CF" opacity=".7" />
              <rect x="826" y="314" width="4" height="16" rx="2" fill="#E9E1CF" opacity=".7" />
              <rect x="835" y="314" width="4" height="16" rx="2" fill="#E9E1CF" opacity=".7" />
              <rect x="844" y="314" width="4" height="16" rx="2" fill="#E9E1CF" opacity=".7" />
              <rect x="853" y="314" width="4" height="16" rx="2" fill="#E9E1CF" opacity=".7" />
              <rect x="862" y="314" width="4" height="16" rx="2" fill="#E9E1CF" opacity=".7" />
              <rect x="871" y="314" width="4" height="16" rx="2" fill="#E9E1CF" opacity=".7" />
              <rect x="880" y="314" width="4" height="16" rx="2" fill="#E9E1CF" opacity=".7" />
            </g>
            <g className="lp-sh lp-sh4">
              <rect x="1074" y="180" width="176" height="150" fill="#2B3A40" />
              <rect x="1080" y="180" width="1.5" height="150" fill="rgba(255,255,255,.06)" />
              <rect x="1092" y="180" width="1.5" height="150" fill="rgba(255,255,255,.06)" />
              <rect x="1104" y="180" width="1.5" height="150" fill="rgba(255,255,255,.06)" />
              <rect x="1116" y="180" width="1.5" height="150" fill="rgba(255,255,255,.06)" />
              <rect x="1128" y="180" width="1.5" height="150" fill="rgba(255,255,255,.06)" />
              <rect x="1140" y="180" width="1.5" height="150" fill="rgba(255,255,255,.06)" />
              <rect x="1152" y="180" width="1.5" height="150" fill="rgba(255,255,255,.06)" />
              <rect x="1164" y="180" width="1.5" height="150" fill="rgba(255,255,255,.06)" />
              <rect x="1176" y="180" width="1.5" height="150" fill="rgba(255,255,255,.06)" />
              <rect x="1188" y="180" width="1.5" height="150" fill="rgba(255,255,255,.06)" />
              <rect x="1200" y="180" width="1.5" height="150" fill="rgba(255,255,255,.06)" />
              <rect x="1212" y="180" width="1.5" height="150" fill="rgba(255,255,255,.06)" />
              <rect x="1224" y="180" width="1.5" height="150" fill="rgba(255,255,255,.06)" />
              <rect x="1236" y="180" width="1.5" height="150" fill="rgba(255,255,255,.06)" />
              <path d="M1062 184L1162 92L1262 184Z" fill="#111A1D" />
              <path d="M1058 186L1162 88L1266 186" fill="none" stroke="#0A1214" strokeWidth="6" strokeLinejoin="round" />
              <rect x="1089" y="197" width="36" height="44" rx="2" fill="#C9D6D8" />
              <rect x="1092" y="200" width="30" height="38" fill="#4FD1A1" fillOpacity=".15" className="lp-stOpen" />
              <rect x="1093.5" y="201.5" width="27" height="35" fill="none" stroke="#4FD1A1" strokeWidth="2" strokeDasharray="4 3" />
              <path d="M1107.0 200v38M1092 219.0h30" stroke="#C9D6D8" strokeWidth="2" />
              <rect x="1144" y="197" width="36" height="44" rx="2" fill="#C9D6D8" />
              <rect x="1147" y="200" width="30" height="38" fill="#4FD1A1" fillOpacity=".15" className="lp-stOpen" />
              <rect x="1148.5" y="201.5" width="27" height="35" fill="none" stroke="#4FD1A1" strokeWidth="2" strokeDasharray="4 3" />
              <path d="M1162.0 200v38M1147 219.0h30" stroke="#C9D6D8" strokeWidth="2" />
              <rect x="1199" y="197" width="36" height="44" rx="2" fill="#C9D6D8" />
              <rect x="1202" y="200" width="30" height="38" fill="#4FD1A1" fillOpacity=".15" className="lp-stOpen" />
              <rect x="1203.5" y="201.5" width="27" height="35" fill="none" stroke="#4FD1A1" strokeWidth="2" strokeDasharray="4 3" />
              <path d="M1217.0 200v38M1202 219.0h30" stroke="#C9D6D8" strokeWidth="2" />
              <rect x="1085" y="267" width="34" height="44" rx="2" fill="#C9D6D8" />
              <rect x="1088" y="270" width="28" height="38" fill="#4FD1A1" fillOpacity=".15" className="lp-stOpen" />
              <rect x="1089.5" y="271.5" width="25" height="35" fill="none" stroke="#4FD1A1" strokeWidth="2" strokeDasharray="4 3" />
              <path d="M1102.0 270v38M1088 289.0h28" stroke="#C9D6D8" strokeWidth="2" />
              <rect x="1123" y="267" width="34" height="44" rx="2" fill="#C9D6D8" />
              <rect x="1126" y="270" width="28" height="38" fill="#4FD1A1" fillOpacity=".15" className="lp-stOpen" />
              <rect x="1127.5" y="271.5" width="25" height="35" fill="none" stroke="#4FD1A1" strokeWidth="2" strokeDasharray="4 3" />
              <path d="M1140.0 270v38M1126 289.0h28" stroke="#C9D6D8" strokeWidth="2" />
              <rect x="1201" y="267" width="34" height="44" rx="2" fill="#C9D6D8" />
              <rect x="1204" y="270" width="28" height="38" fill="#4FD1A1" fillOpacity=".15" className="lp-stOpen" />
              <rect x="1205.5" y="271.5" width="25" height="35" fill="none" stroke="#4FD1A1" strokeWidth="2" strokeDasharray="4 3" />
              <path d="M1218.0 270v38M1204 289.0h28" stroke="#C9D6D8" strokeWidth="2" />
              <rect x="1161" y="287" width="32" height="43" rx="3" fill="#1A1310" />
              <rect x="1164" y="290" width="26" height="40" rx="2" fill="#1E2A2E" />
              <circle cx="1184" cy="310.0" r="1.6" fill="#FFD45E" />
              <rect x="1169" y="296" width="16" height="9" rx="1" fill="#FFD45E" opacity=".75" />
              <circle cx="1177.0" cy="284" r="2.4" fill="#FFF2C4" />
              <rect x="1158" y="324" width="38" height="3" fill="#55463A" />
              <rect x="1154" y="327" width="46" height="3" fill="#463A30" />
            </g>
            <g className="lp-sh lp-sh5">
              <rect x="1284" y="220" width="136" height="110" fill="#3A3F44" />
              <path d="M1272 222L1352 162L1432 222Z" fill="#24292D" />
              <rect x="1295" y="233" width="32" height="38" rx="2" fill="#8B979A" />
              <rect x="1298" y="236" width="26" height="32" fill="#132429" />
              <path d="M1302 262l13.0 -16.0" stroke="rgba(255,255,255,.08)" strokeWidth="3" />
              <path d="M1311.0 236v32M1298 252.0h26" stroke="#8B979A" strokeWidth="2" />
              <rect x="1373" y="233" width="32" height="38" rx="2" fill="#8B979A" />
              <rect x="1376" y="236" width="26" height="32" fill="#132429" />
              <path d="M1380 262l13.0 -16.0" stroke="rgba(255,255,255,.08)" strokeWidth="3" />
              <path d="M1389.0 236v32M1376 252.0h26" stroke="#8B979A" strokeWidth="2" />
              <rect x="1295" y="281" width="32" height="38" rx="2" fill="#8B979A" />
              <rect x="1298" y="284" width="26" height="32" fill="#132429" />
              <path d="M1302 310l13.0 -16.0" stroke="rgba(255,255,255,.08)" strokeWidth="3" />
              <path d="M1311.0 284v32M1298 300.0h26" stroke="#8B979A" strokeWidth="2" />
              <rect x="1337" y="289" width="30" height="41" rx="3" fill="#1A1310" />
              <rect x="1340" y="292" width="24" height="38" rx="2" fill="#2A2E31" />
              <circle cx="1358" cy="311.0" r="1.6" fill="#FFD45E" />
              <rect x="1345" y="298" width="14" height="9" rx="1" fill="#FFD45E" opacity=".75" />
              <circle cx="1352.0" cy="286" r="2.4" fill="#FFF2C4" />
              <rect x="1334" y="324" width="36" height="3" fill="#55463A" />
              <rect x="1330" y="327" width="44" height="3" fill="#463A30" />
              <rect x="1405" y="312" width="3" height="20" fill="#6B5440" />
              <rect x="1384" y="292" width="46" height="22" rx="2" fill="#fff" stroke="#B4471F" strokeWidth="1.5" />
              <text x="1407" y="306.5" textAnchor="middle" fontSize="7.5" fontWeight="800" fill="#B4471F" style={{ fontFamily: "var(--font-body), sans-serif" }}>{"FOR RENT"}
              </text>
              <circle cx="1352" cy="136" r="9" fill="none" stroke="#FFD45E" strokeWidth="2" className="lp-stRing" />
              <circle cx="1352" cy="136" r="9" fill="none" stroke="#FFD45E" strokeWidth="2" className="lp-stRing" style={{ animationDelay: "1.1s" }} />
              <path d="M1352 152c-9-10-14-16-14-23a14 14 0 0 1 28 0c0 7-5 13-14 23z" fill="#FFD45E" />
              <circle cx="1352" cy="129" r="5" fill="#4A3300" />
            </g>
            <rect x="0" y="326" width="1440" height="10" fill="#16302A" />
            <rect x="0" y="334" width="1440" height="16" fill="#2C4044" />
            <rect x="0" y="334" width="1.5" height="16" fill="#22363A" />
            <rect x="36" y="334" width="1.5" height="16" fill="#22363A" />
            <rect x="72" y="334" width="1.5" height="16" fill="#22363A" />
            <rect x="108" y="334" width="1.5" height="16" fill="#22363A" />
            <rect x="144" y="334" width="1.5" height="16" fill="#22363A" />
            <rect x="180" y="334" width="1.5" height="16" fill="#22363A" />
            <rect x="216" y="334" width="1.5" height="16" fill="#22363A" />
            <rect x="252" y="334" width="1.5" height="16" fill="#22363A" />
            <rect x="288" y="334" width="1.5" height="16" fill="#22363A" />
            <rect x="324" y="334" width="1.5" height="16" fill="#22363A" />
            <rect x="360" y="334" width="1.5" height="16" fill="#22363A" />
            <rect x="396" y="334" width="1.5" height="16" fill="#22363A" />
            <rect x="432" y="334" width="1.5" height="16" fill="#22363A" />
            <rect x="468" y="334" width="1.5" height="16" fill="#22363A" />
            <rect x="504" y="334" width="1.5" height="16" fill="#22363A" />
            <rect x="540" y="334" width="1.5" height="16" fill="#22363A" />
            <rect x="576" y="334" width="1.5" height="16" fill="#22363A" />
            <rect x="612" y="334" width="1.5" height="16" fill="#22363A" />
            <rect x="648" y="334" width="1.5" height="16" fill="#22363A" />
            <rect x="684" y="334" width="1.5" height="16" fill="#22363A" />
            <rect x="720" y="334" width="1.5" height="16" fill="#22363A" />
            <rect x="756" y="334" width="1.5" height="16" fill="#22363A" />
            <rect x="792" y="334" width="1.5" height="16" fill="#22363A" />
            <rect x="828" y="334" width="1.5" height="16" fill="#22363A" />
            <rect x="864" y="334" width="1.5" height="16" fill="#22363A" />
            <rect x="900" y="334" width="1.5" height="16" fill="#22363A" />
            <rect x="936" y="334" width="1.5" height="16" fill="#22363A" />
            <rect x="972" y="334" width="1.5" height="16" fill="#22363A" />
            <rect x="1008" y="334" width="1.5" height="16" fill="#22363A" />
            <rect x="1044" y="334" width="1.5" height="16" fill="#22363A" />
            <rect x="1080" y="334" width="1.5" height="16" fill="#22363A" />
            <rect x="1116" y="334" width="1.5" height="16" fill="#22363A" />
            <rect x="1152" y="334" width="1.5" height="16" fill="#22363A" />
            <rect x="1188" y="334" width="1.5" height="16" fill="#22363A" />
            <rect x="1224" y="334" width="1.5" height="16" fill="#22363A" />
            <rect x="1260" y="334" width="1.5" height="16" fill="#22363A" />
            <rect x="1296" y="334" width="1.5" height="16" fill="#22363A" />
            <rect x="1332" y="334" width="1.5" height="16" fill="#22363A" />
            <rect x="1368" y="334" width="1.5" height="16" fill="#22363A" />
            <rect x="1404" y="334" width="1.5" height="16" fill="#22363A" />
            <rect x="0" y="350" width="1440" height="3" fill="#3E5559" />
            <rect x="0" y="353" width="1440" height="87" fill="url(#stRoad)" />
            <line x1="0" y1="392" x2="1460" y2="392" stroke="#FFD45E" strokeOpacity=".5" strokeWidth="3" strokeDasharray="26 22" className="lp-stDash" />
            <g className="lp-stFlick">
              <path d="M346 270 L266 440 L426 440 Z" fill="url(#stCone)" />
              <ellipse cx="346" cy="372" rx="70" ry="12" fill="#FFD45E" opacity=".16" filter="url(#stBlur)" />
            </g>
            <rect x="344" y="270" width="4" height="74" fill="#0B1A1D" />
            <path d="M336 268h20l-4 -10h-12z" fill="#0B1A1D" />
            <circle cx="346" cy="268" r="4.5" fill="#FFF2C4" />
            <circle cx="346" cy="266" r="22" fill="url(#stBulb)" />
            <g className="lp-stFlick">
              <path d="M786 270 L706 440 L866 440 Z" fill="url(#stCone)" />
              <ellipse cx="786" cy="372" rx="70" ry="12" fill="#FFD45E" opacity=".16" filter="url(#stBlur)" />
            </g>
            <rect x="784" y="270" width="4" height="74" fill="#0B1A1D" />
            <path d="M776 268h20l-4 -10h-12z" fill="#0B1A1D" />
            <circle cx="786" cy="268" r="4.5" fill="#FFF2C4" />
            <circle cx="786" cy="266" r="22" fill="url(#stBulb)" />
            <g className="lp-stFlick">
              <path d="M1262 270 L1182 440 L1342 440 Z" fill="url(#stCone)" />
              <ellipse cx="1262" cy="372" rx="70" ry="12" fill="#FFD45E" opacity=".16" filter="url(#stBlur)" />
            </g>
            <rect x="1260" y="270" width="4" height="74" fill="#0B1A1D" />
            <path d="M1252 268h20l-4 -10h-12z" fill="#0B1A1D" />
            <circle cx="1262" cy="268" r="4.5" fill="#FFF2C4" />
            <circle cx="1262" cy="266" r="22" fill="url(#stBulb)" />
            <g>
              <rect x="1090" y="350" width="104" height="40" rx="4" fill="#E9EEEC" />
              <text x="1142" y="368" textAnchor="middle" fontSize="10" fontWeight="800" fill="#0B6E4F" letterSpacing=".08em" style={{ fontFamily: "var(--font-head), sans-serif" }}>{"FURNITURE"}
              </text>
              <text x="1142" y="381" textAnchor="middle" fontSize="8.5" fontWeight="700" fill="#5E6E73" style={{ fontFamily: "var(--font-body), sans-serif" }}>{"for 418 Pine St"}
              </text>
              <path d="M1194 360h22l12 14v16h-34z" fill="#4FD1A1" />
              <rect x="1200" y="364" width="14" height="10" rx="1" fill="#BFEBDD" />
              <circle cx="1110" cy="392" r="7" fill="#0B1416" />
              <circle cx="1110" cy="392" r="3" fill="#5E6E73" />
              <circle cx="1206" cy="392" r="7" fill="#0B1416" />
              <circle cx="1206" cy="392" r="3" fill="#5E6E73" />
              <rect x="1226" y="380" width="4" height="4" fill="#FFF2C4" />
              <path d="M1072 372h18v18h-18z" fill="#B98A5A" />
              <path d="M1072 372h18M1081 372v18" stroke="#8C6440" strokeWidth="1" />
            </g>
            <g className="lp-stCar">
              <path d="M0 0 L260 -14 L260 14 Z" fill="url(#stBeam)" transform="translate(70 418)" />
              <path d="M0 418h70l-6 -14l-14 -10h-30l-12 10h-8z" fill="#C8553D" />
              <path d="M24 396h24l10 8h-40z" fill="#BFD9E0" opacity=".85" />
              <circle cx="16" cy="420" r="6" fill="#0B1416" />
              <circle cx="56" cy="420" r="6" fill="#0B1416" />
              <rect x="66" y="408" width="5" height="4" fill="#FFF2C4" />
              <rect x="0" y="408" width="3" height="4" fill="#FF5A4E" />
            </g>
            <g className="lp-stWalk" style={{ "--x0": "930px", "--x1": "1150px", animationDuration: "16s", animationDelay: "0s" } as CSSProperties}>
              <g transform="translate(0 346)">
                <rect x="-86.39999999999999" y="-46" width="172.79999999999998" height="15" rx="7.5" fill="#4FD1A1" />
                <text x="0" y="-35.5" textAnchor="middle" fontSize="9" fontWeight="800" fill="#06291D" style={{ fontFamily: "var(--font-body), sans-serif" }}>{"Derrick H. · seeing his room"}
                </text>
                <g className="lp-stBob">
                  <circle cx="0" cy="-22" r="3.6" fill="#E7F4F0" />
                  <path d="M-4 -17h8l1.5 9h-2l-0.5 8h-2l-1 -6l-1 6h-2l-0.5 -8h-2z" fill="#E7F4F0" />
                  <rect x="-8" y="-16" width="9" height="8" fill="#B98A5A" />
                </g>
              </g>
            </g>
            <g className="lp-stWalk" style={{ "--x0": "620px", "--x1": "880px", animationDuration: "19s", animationDelay: "-6s" } as CSSProperties}>
              <g transform="translate(0 346)">
                <rect x="-52.8" y="-46" width="105.6" height="15" rx="7.5" fill="#A9C6FF" />
                <text x="0" y="-35.5" textAnchor="middle" fontSize="9" fontWeight="800" fill="#06291D" style={{ fontFamily: "var(--font-body), sans-serif" }}>{"Caseworker visit"}
                </text>
                <g className="lp-stBob">
                  <circle cx="0" cy="-22" r="3.6" fill="#E7F4F0" />
                  <path d="M-4 -17h8l1.5 9h-2l-0.5 8h-2l-1 -6l-1 6h-2l-0.5 -8h-2z" fill="#E7F4F0" />
                  <rect x="3" y="-15" width="6" height="8" rx="1" fill="#FFF" />
                  <rect x="4" y="-14" width="4" height="1" fill="#5E6E73" />
                </g>
              </g>
            </g>
            <g className="lp-stWalk" style={{ "--x0": "300px", "--x1": "470px", animationDuration: "15s", animationDelay: "-3s" } as CSSProperties}>
              <g transform="translate(0 346)">
                <rect x="-50.0" y="-46" width="100.0" height="15" rx="7.5" fill="#FFD45E" />
                <text x="0" y="-35.5" textAnchor="middle" fontSize="9" fontWeight="800" fill="#06291D" style={{ fontFamily: "var(--font-body), sans-serif" }}>{"Tanya R. · tour"}
                </text>
                <g className="lp-stBob">
                  <circle cx="0" cy="-22" r="3.6" fill="#E7F4F0" />
                  <path d="M-4 -17h8l1.5 9h-2l-0.5 8h-2l-1 -6l-1 6h-2l-0.5 -8h-2z" fill="#E7F4F0" />
                </g>
              </g>
            </g>
            <circle cx="1362" cy="308" r="1.8" fill="#FFF3A8" className="lp-stFly" style={{ animationDelay: "-0.7s" }} />
            <circle cx="235" cy="296" r="1.8" fill="#FFF3A8" className="lp-stFly" style={{ animationDelay: "-0.9s" }} />
            <circle cx="99" cy="287" r="1.8" fill="#FFF3A8" className="lp-stFly" style={{ animationDelay: "-1.3s" }} />
            <circle cx="559" cy="325" r="1.8" fill="#FFF3A8" className="lp-stFly" style={{ animationDelay: "-0.2s" }} />
            <circle cx="1322" cy="315" r="1.8" fill="#FFF3A8" className="lp-stFly" style={{ animationDelay: "-2.7s" }} />
            <circle cx="1091" cy="296" r="1.8" fill="#FFF3A8" className="lp-stFly" style={{ animationDelay: "-1.2s" }} />
            <circle cx="464" cy="285" r="1.8" fill="#FFF3A8" className="lp-stFly" style={{ animationDelay: "-3.5s" }} />
            <circle cx="51" cy="290" r="1.8" fill="#FFF3A8" className="lp-stFly" style={{ animationDelay: "-1.0s" }} />
            <circle cx="503" cy="333" r="1.8" fill="#FFF3A8" className="lp-stFly" style={{ animationDelay: "-3.0s" }} />
            <circle cx="346" cy="327" r="1.8" fill="#FFF3A8" className="lp-stFly" style={{ animationDelay: "-3.7s" }} />
            <circle cx="413" cy="304" r="1.8" fill="#FFF3A8" className="lp-stFly" style={{ animationDelay: "-1.3s" }} />
            <circle cx="509" cy="304" r="1.8" fill="#FFF3A8" className="lp-stFly" style={{ animationDelay: "-3.6s" }} />
            <circle cx="1311" cy="324" r="1.8" fill="#FFF3A8" className="lp-stFly" style={{ animationDelay: "-3.9s" }} />
            <circle cx="1118" cy="310" r="1.8" fill="#FFF3A8" className="lp-stFly" style={{ animationDelay: "-1.9s" }} />
            <circle cx="1106" cy="324" r="1.8" fill="#FFF3A8" className="lp-stFly" style={{ animationDelay: "-0.0s" }} />
            <circle cx="74" cy="307" r="1.8" fill="#FFF3A8" className="lp-stFly" style={{ animationDelay: "-3.8s" }} />
            <circle cx="498" cy="316" r="1.8" fill="#FFF3A8" className="lp-stFly" style={{ animationDelay: "-3.5s" }} />
            <circle cx="454" cy="305" r="1.8" fill="#FFF3A8" className="lp-stFly" style={{ animationDelay: "-2.5s" }} />
            <g className="lp-stCall">
              <path d="M226 82 V100" stroke="#FFD45E" strokeWidth="1.5" strokeDasharray="2 3" opacity=".8" />
              <rect x="139.8" y="58" width="172.39999999999998" height="24" rx="12" fill="#FFD45E" />
              <text x="226" y="74" textAnchor="middle" fontSize="11" fontWeight="800" fill="#4A3300" style={{ fontFamily: "var(--font-body), sans-serif" }}>{"77 Oak Ct · 10 of 10 lit"}
              </text>
            </g>
            <g className="lp-stCall">
              <path d="M417 128 V146" stroke="#FFF0A6" strokeWidth="1.5" strokeDasharray="2 3" opacity=".8" />
              <rect x="352.15" y="104" width="129.7" height="24" rx="12" fill="#FFF0A6" />
              <text x="417" y="120" textAnchor="middle" fontSize="11" fontWeight="800" fill="#6C4A00" style={{ fontFamily: "var(--font-body), sans-serif" }}>{"1420 Maple · full"}
              </text>
            </g>
            <g className="lp-stCall">
              <path d="M646 76 V94" stroke="#FFE1DE" strokeWidth="1.5" strokeDasharray="2 3" opacity=".8" />
              <rect x="559.8" y="52" width="172.39999999999998" height="24" rx="12" fill="#FFE1DE" />
              <text x="646" y="68" textAnchor="middle" fontSize="11" fontWeight="800" fill="#9B1C1C" style={{ fontFamily: "var(--font-body), sans-serif" }}>{"9 Birch Ln · 1 rent late"}
              </text>
            </g>
            <g className="lp-stCall">
              <path d="M906 106 V124" stroke="#4FD1A1" strokeWidth="1.5" strokeDasharray="2 3" opacity=".8" />
              <rect x="804.55" y="82" width="202.89999999999998" height="24" rx="12" fill="#4FD1A1" />
              <text x="906" y="98" textAnchor="middle" fontSize="11" fontWeight="800" fill="#06291D" style={{ fontFamily: "var(--font-body), sans-serif" }}>{"305 Elm St · referral matched"}
              </text>
            </g>
            <g className="lp-stCall">
              <path d="M1162 70 V88" stroke="#FFF0A6" strokeWidth="1.5" strokeDasharray="2 3" opacity=".8" />
              <rect x="1069.7" y="46" width="184.6" height="24" rx="12" fill="#FFF0A6" />
              <text x="1162" y="62" textAnchor="middle" fontSize="11" fontWeight="800" fill="#6C4A00" style={{ fontFamily: "var(--font-body), sans-serif" }}>{"418 Pine St · opens Dec 20"}
              </text>
            </g>
            <g className="lp-stCall">
              <path d="M1352 76 V114" stroke="#FFFFFF" strokeWidth="1.5" strokeDasharray="2 3" opacity=".8" />
              <rect x="1265.8" y="52" width="172.39999999999998" height="24" rx="12" fill="#FFFFFF" />
              <text x="1352" y="68" textAnchor="middle" fontSize="11" fontWeight="800" fill="#B4471F" style={{ fontFamily: "var(--font-body), sans-serif" }}>{"2210 Cedar Rd · for rent"}
              </text>
            </g>
            <g className="lp-tip lp-tip0" filter="url(#stShadow)">
              <rect x="119.0" y="6" width="214" height="86" rx="14" fill="#FFFFFF" />
              <text x="133.0" y="28" fontSize="13" fontWeight="800" fill="#14252E" style={{ fontFamily: "var(--font-head), sans-serif" }}>{"77 Oak Ct"}
              </text>
              <text x="133.0" y="48" fontSize="11" fontWeight="800" fill="#0B5D43" style={{ fontFamily: "var(--font-body), sans-serif" }}>{"10 of 10 beds lit"}
              </text>
              <text x="133.0" y="65" fontSize="11" fontWeight="600" fill="#5E6E73" style={{ fontFamily: "var(--font-body), sans-serif" }}>{"$9,000 rent in · all paid"}
              </text>
              <text x="133.0" y="82" fontSize="11" fontWeight="600" fill="#5E6E73" style={{ fontFamily: "var(--font-body), sans-serif" }}>{"Next: lease renewal in March"}
              </text>
            </g>
            <g className="lp-tip lp-tip1" filter="url(#stShadow)">
              <rect x="310.0" y="52" width="214" height="86" rx="14" fill="#FFFFFF" />
              <text x="324.0" y="74" fontSize="13" fontWeight="800" fill="#14252E" style={{ fontFamily: "var(--font-head), sans-serif" }}>{"1420 Maple Ave"}
              </text>
              <text x="324.0" y="94" fontSize="11" fontWeight="800" fill="#0B5D43" style={{ fontFamily: "var(--font-body), sans-serif" }}>{"4 of 4 beds lit"}
              </text>
              <text x="324.0" y="111" fontSize="11" fontWeight="600" fill="#5E6E73" style={{ fontFamily: "var(--font-body), sans-serif" }}>{"$3,600 rent in · all paid"}
              </text>
              <text x="324.0" y="128" fontSize="11" fontWeight="600" fill="#5E6E73" style={{ fontFamily: "var(--font-body), sans-serif" }}>{"Next: extinguisher check Dec 2"}
              </text>
            </g>
            <g className="lp-tip lp-tip2" filter="url(#stShadow)">
              <rect x="539.0" y="0" width="214" height="86" rx="14" fill="#FFFFFF" />
              <text x="553.0" y="22" fontSize="13" fontWeight="800" fill="#14252E" style={{ fontFamily: "var(--font-head), sans-serif" }}>{"9 Birch Ln"}
              </text>
              <text x="553.0" y="42" fontSize="11" fontWeight="800" fill="#0B5D43" style={{ fontFamily: "var(--font-body), sans-serif" }}>{"11 of 12 beds lit"}
              </text>
              <text x="553.0" y="59" fontSize="11" fontWeight="600" fill="#5E6E73" style={{ fontFamily: "var(--font-body), sans-serif" }}>{"$8,800 in · Chris N. 2 days late"}
              </text>
              <text x="553.0" y="76" fontSize="11" fontWeight="600" fill="#5E6E73" style={{ fontFamily: "var(--font-body), sans-serif" }}>{"Next: 1 open bed · 3 on waitlist"}
              </text>
            </g>
            <g className="lp-tip lp-tip3" filter="url(#stShadow)">
              <rect x="799.0" y="30" width="214" height="86" rx="14" fill="#FFFFFF" />
              <text x="813.0" y="52" fontSize="13" fontWeight="800" fill="#14252E" style={{ fontFamily: "var(--font-head), sans-serif" }}>{"305 Elm St"}
              </text>
              <text x="813.0" y="72" fontSize="11" fontWeight="800" fill="#0B5D43" style={{ fontFamily: "var(--font-body), sans-serif" }}>{"6 of 8 beds lit"}
              </text>
              <text x="813.0" y="89" fontSize="11" fontWeight="600" fill="#5E6E73" style={{ fontFamily: "var(--font-body), sans-serif" }}>{"$6,500 rent in"}
              </text>
              <text x="813.0" y="106" fontSize="11" fontWeight="600" fill="#5E6E73" style={{ fontFamily: "var(--font-body), sans-serif" }}>{"Next: referral moves into Room 3B"}
              </text>
            </g>
            <g className="lp-tip lp-tip4" filter="url(#stShadow)">
              <rect x="1055.0" y="-6" width="214" height="86" rx="14" fill="#FFFFFF" />
              <text x="1069.0" y="16" fontSize="13" fontWeight="800" fill="#14252E" style={{ fontFamily: "var(--font-head), sans-serif" }}>{"418 Pine St"}
              </text>
              <text x="1069.0" y="36" fontSize="11" fontWeight="800" fill="#0B5D43" style={{ fontFamily: "var(--font-body), sans-serif" }}>{"6 beds · 6 people matched"}
              </text>
              <text x="1069.0" y="53" fontSize="11" fontWeight="600" fill="#5E6E73" style={{ fontFamily: "var(--font-body), sans-serif" }}>{"Opens Dec 20 · launch step 5 of 8"}
              </text>
              <text x="1069.0" y="70" fontSize="11" fontWeight="600" fill="#5E6E73" style={{ fontFamily: "var(--font-body), sans-serif" }}>{"Next: safety check"}
              </text>
            </g>
            <g className="lp-tip lp-tip5" filter="url(#stShadow)">
              <rect x="1218" y="20" width="214" height="86" rx="14" fill="#FFFFFF" />
              <text x="1232" y="42" fontSize="13" fontWeight="800" fill="#14252E" style={{ fontFamily: "var(--font-head), sans-serif" }}>{"2210 Cedar Rd"}
              </text>
              <text x="1232" y="62" fontSize="11" fontWeight="800" fill="#0B5D43" style={{ fontFamily: "var(--font-body), sans-serif" }}>{"Owner lead · deal step 4 of 6"}
              </text>
              <text x="1232" y="79" fontSize="11" fontWeight="600" fill="#5E6E73" style={{ fontFamily: "var(--font-body), sans-serif" }}>{"Deal check: $3,950 a month profit"}
              </text>
              <text x="1232" y="96" fontSize="11" fontWeight="600" fill="#5E6E73" style={{ fontFamily: "var(--font-body), sans-serif" }}>{"Next: tour on Saturday"}
              </text>
            </g>
          </svg>
        </div>
      </section>
      <div aria-label="Where houses and residents come from" style={{ background: "#0E1D20", overflow: "hidden", padding: "18px 0 20px", borderTop: "1px solid rgba(255,255,255,.06)" }}>
        <div className="lp-marq">
          {v.marquee.map((m, m_i) => (
            <Fragment key={m_i}>
              <span className="lp-mi">
                <i aria-hidden="true">{m.i}
                </i>{m.t}
              </span>
            </Fragment>
          ))}
        </div>
      </div>
      <section id="journey" className="lp-sec" style={{ background: "linear-gradient(180deg,#FFF8DF 0%, #F7F5EF 40%, #F3F6F5 100%)", padding: "110px 0 120px" }}>
        <div className="lp-wrap">
          <div style={{ textAlign: "center", maxWidth: "840px", margin: "0 auto" }}>
            <div className="lp-eyebrow">{"Follow one house"}
            </div>
            <h2 className="lp-h" style={{ fontSize: "clamp(40px, 4.6vw, 64px)", marginTop: "18px" }}>{"From a for-rent sign "}
              <span className="lp-acc">{"to every window lit."}
              </span>
            </h2>
            <p className="lp-lead" style={{ margin: "22px auto 0" }}>{"Click through five steps. The day turns to night as the house fills, and every screen is a real CoBunk screen with a sample house at 418 Pine St."}
            </p>
          </div>
          <div role="tablist" className="lp-jtabs" aria-label="House journey" style={{ display: "flex", justifyContent: "center", flexWrap: "wrap", margin: "40px auto 0", padding: "10px 14px", borderRadius: "999px", background: "rgba(255,255,255,.75)", border: "1px solid #E4E8E6", boxShadow: "0 16px 40px rgba(20,37,46,.08)", width: "fit-content", maxWidth: "100%" }}>
            {v.steps.map((s, s_i) => (
              <Fragment key={s_i}>
                <span style={{ display: "flex", alignItems: "center" }}>{" "}
                  <button className="lp-step" role="tab" type="button" aria-selected={s.sel} onClick={s.go} style={{ borderColor: s.bd, boxShadow: s.sh }}>
                    <b style={{ background: s.nb, color: s.nf, boxShadow: s.glow }}>{s.n}
                    </b>{s.t}
                  </button>{" "}
                  {s.line ? (
                    <>
                      <span aria-hidden="true" className="lp-jline" style={{ width: "50px", height: "3px", borderRadius: "2px", background: s.lc }} />
                    </>
                  ) : null}{" "}
                </span>
              </Fragment>
            ))}
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "44px", alignItems: "flex-start", marginTop: "56px" }}>
            <div style={{ flex: "999 1 600px", minWidth: "0" }}>
              <div className="lp-jscene lp-jscene-m" role="img" aria-label={v.sc.alt} style={{ position: "relative", height: "500px", borderRadius: "32px", overflow: "hidden", background: v.sc.sky, boxShadow: "0 40px 80px -30px rgba(20,37,46,.45)", transition: "background .8s ease" }}>
                <svg className="lp-jsvg" viewBox="0 0 800 500" preserveAspectRatio="xMidYMax slice" aria-hidden="true" style={{ position: "absolute", inset: "0", width: "100%", height: "100%" }}>
                  <defs>
                    <linearGradient id="jLit" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0" stopColor="#FFF4CC" />
                      <stop offset=".55" stopColor="#FFD45E" />
                      <stop offset="1" stopColor="#F0AC2E" />
                    </linearGradient>
                    <radialGradient id="jBulb">
                      <stop offset="0" stopColor="#FFF2C4" stopOpacity=".95" />
                      <stop offset="1" stopColor="#FFD45E" stopOpacity="0" />
                    </radialGradient>
                    <radialGradient id="jPool">
                      <stop offset="0" stopColor="#FFD45E" stopOpacity=".55" />
                      <stop offset="1" stopColor="#FFD45E" stopOpacity="0" />
                    </radialGradient>
                    <radialGradient id="jSun">
                      <stop offset="0" stopColor="#FFF8D6" />
                      <stop offset=".55" stopColor="#FFE27A" />
                      <stop offset="1" stopColor="#FFD45E" stopOpacity="0" />
                    </radialGradient>
                    <linearGradient id="jLawn" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0" stopColor="#7FA86A" />
                      <stop offset="1" stopColor="#55804A" />
                    </linearGradient>
                    <linearGradient id="jScan" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0" stopColor="#4FD1A1" stopOpacity="0" />
                      <stop offset=".85" stopColor="#4FD1A1" stopOpacity=".35" />
                      <stop offset="1" stopColor="#4FD1A1" stopOpacity=".9" />
                    </linearGradient>
                    <filter id="jBlur" x="-50%" y="-50%" width="200%" height="200%">
                      <feGaussianBlur stdDeviation="6" />
                    </filter>
                    <filter id="jShadow" x="-20%" y="-20%" width="140%" height="150%">
                      <feDropShadow dx="0" dy="6" stdDeviation="6" floodColor="#000" floodOpacity=".25" />
                    </filter>
                    <clipPath id="jHouseClip">
                      <path d="M250 222 L400 104 L550 222 V410 H250 Z" />
                    </clipPath>
                  </defs>
                  <g style={{ opacity: v.sc.night, transition: "opacity .8s ease" }}>
                    <circle cx="473" cy="231" r="1.6" fill="#fff" style={{ animation: "lp-cbTwinkle 4.6s ease-in-out -0.9s infinite" }} />
                    <circle cx="472" cy="140" r="1.6" fill="#fff" style={{ animation: "lp-cbTwinkle 2.6s ease-in-out -0.8s infinite" }} />
                    <circle cx="497" cy="171" r="1.6" fill="#fff" style={{ animation: "lp-cbTwinkle 4.4s ease-in-out -3.6s infinite" }} />
                    <circle cx="320" cy="46" r="1" fill="#fff" style={{ animation: "lp-cbTwinkle 3.6s ease-in-out -0.4s infinite" }} />
                    <circle cx="659" cy="20" r="1.6" fill="#fff" style={{ animation: "lp-cbTwinkle 4.9s ease-in-out -0.1s infinite" }} />
                    <circle cx="679" cy="199" r="1.6" fill="#fff" style={{ animation: "lp-cbTwinkle 4.0s ease-in-out -1.5s infinite" }} />
                    <circle cx="551" cy="26" r="1" fill="#fff" style={{ animation: "lp-cbTwinkle 2.1s ease-in-out -0.5s infinite" }} />
                    <circle cx="624" cy="17" r="1.2" fill="#fff" style={{ animation: "lp-cbTwinkle 3.0s ease-in-out -1.6s infinite" }} />
                    <circle cx="210" cy="142" r="1" fill="#fff" style={{ animation: "lp-cbTwinkle 3.9s ease-in-out -2.0s infinite" }} />
                    <circle cx="688" cy="31" r="1.2" fill="#fff" style={{ animation: "lp-cbTwinkle 4.0s ease-in-out -2.4s infinite" }} />
                    <circle cx="574" cy="248" r="1" fill="#fff" style={{ animation: "lp-cbTwinkle 4.1s ease-in-out -2.7s infinite" }} />
                    <circle cx="245" cy="141" r="1.2" fill="#fff" style={{ animation: "lp-cbTwinkle 2.1s ease-in-out -1.7s infinite" }} />
                    <circle cx="120" cy="112" r="1" fill="#fff" style={{ animation: "lp-cbTwinkle 4.5s ease-in-out -2.5s infinite" }} />
                    <circle cx="27" cy="226" r="1.6" fill="#fff" style={{ animation: "lp-cbTwinkle 2.0s ease-in-out -3.2s infinite" }} />
                    <circle cx="63" cy="130" r="1.2" fill="#fff" style={{ animation: "lp-cbTwinkle 4.9s ease-in-out -2.4s infinite" }} />
                    <circle cx="84" cy="154" r="1.6" fill="#fff" style={{ animation: "lp-cbTwinkle 2.6s ease-in-out -1.3s infinite" }} />
                    <circle cx="354" cy="32" r="1.2" fill="#fff" style={{ animation: "lp-cbTwinkle 3.0s ease-in-out -0.1s infinite" }} />
                    <circle cx="786" cy="246" r="1" fill="#fff" style={{ animation: "lp-cbTwinkle 2.4s ease-in-out -1.2s infinite" }} />
                    <circle cx="21" cy="25" r="1.2" fill="#fff" style={{ animation: "lp-cbTwinkle 4.4s ease-in-out -3.3s infinite" }} />
                    <circle cx="582" cy="58" r="1.2" fill="#fff" style={{ animation: "lp-cbTwinkle 3.5s ease-in-out -0.1s infinite" }} />
                    <circle cx="144" cy="117" r="1.6" fill="#fff" style={{ animation: "lp-cbTwinkle 3.2s ease-in-out -2.4s infinite" }} />
                    <circle cx="227" cy="10" r="1.2" fill="#fff" style={{ animation: "lp-cbTwinkle 4.6s ease-in-out -0.1s infinite" }} />
                    <circle cx="616" cy="87" r="1" fill="#fff" style={{ animation: "lp-cbTwinkle 2.6s ease-in-out -2.4s infinite" }} />
                    <circle cx="626" cy="174" r="1.6" fill="#fff" style={{ animation: "lp-cbTwinkle 2.3s ease-in-out -0.0s infinite" }} />
                    <circle cx="228" cy="123" r="1.2" fill="#fff" style={{ animation: "lp-cbTwinkle 2.0s ease-in-out -1.6s infinite" }} />
                    <circle cx="313" cy="108" r="1" fill="#fff" style={{ animation: "lp-cbTwinkle 2.2s ease-in-out -3.2s infinite" }} />
                    <circle cx="661" cy="72" r="1" fill="#fff" style={{ animation: "lp-cbTwinkle 3.8s ease-in-out -2.5s infinite" }} />
                    <circle cx="474" cy="42" r="1.6" fill="#fff" style={{ animation: "lp-cbTwinkle 3.5s ease-in-out -1.7s infinite" }} />
                    <circle cx="405" cy="56" r="1.6" fill="#fff" style={{ animation: "lp-cbTwinkle 2.5s ease-in-out -0.4s infinite" }} />
                    <circle cx="635" cy="73" r="1.6" fill="#fff" style={{ animation: "lp-cbTwinkle 2.6s ease-in-out -1.0s infinite" }} />
                    <circle cx="577" cy="60" r="1.6" fill="#fff" style={{ animation: "lp-cbTwinkle 4.9s ease-in-out -0.5s infinite" }} />
                    <circle cx="628" cy="30" r="1.2" fill="#fff" style={{ animation: "lp-cbTwinkle 2.1s ease-in-out -3.6s infinite" }} />
                    <circle cx="534" cy="75" r="1" fill="#fff" style={{ animation: "lp-cbTwinkle 4.2s ease-in-out -2.4s infinite" }} />
                    <circle cx="440" cy="220" r="1.6" fill="#fff" style={{ animation: "lp-cbTwinkle 3.5s ease-in-out -1.9s infinite" }} />
                    <circle cx="747" cy="27" r="1" fill="#fff" style={{ animation: "lp-cbTwinkle 2.7s ease-in-out -1.8s infinite" }} />
                    <circle cx="640" cy="167" r="1" fill="#fff" style={{ animation: "lp-cbTwinkle 2.8s ease-in-out -0.3s infinite" }} />
                    <circle cx="218" cy="201" r="1" fill="#fff" style={{ animation: "lp-cbTwinkle 2.2s ease-in-out -2.4s infinite" }} />
                    <circle cx="265" cy="25" r="1" fill="#fff" style={{ animation: "lp-cbTwinkle 2.5s ease-in-out -2.5s infinite" }} />
                    <circle cx="595" cy="43" r="1" fill="#fff" style={{ animation: "lp-cbTwinkle 3.1s ease-in-out -0.4s infinite" }} />
                    <circle cx="348" cy="178" r="1.6" fill="#fff" style={{ animation: "lp-cbTwinkle 4.1s ease-in-out -1.7s infinite" }} />
                    <circle cx="153" cy="161" r="1" fill="#fff" style={{ animation: "lp-cbTwinkle 4.8s ease-in-out -2.1s infinite" }} />
                    <circle cx="376" cy="189" r="1.2" fill="#fff" style={{ animation: "lp-cbTwinkle 4.9s ease-in-out -3.9s infinite" }} />
                    <circle cx="661" cy="29" r="1.2" fill="#fff" style={{ animation: "lp-cbTwinkle 2.2s ease-in-out -2.8s infinite" }} />
                    <circle cx="149" cy="28" r="1" fill="#fff" style={{ animation: "lp-cbTwinkle 3.4s ease-in-out -2.5s infinite" }} />
                    <circle cx="55" cy="240" r="1.6" fill="#fff" style={{ animation: "lp-cbTwinkle 4.2s ease-in-out -3.5s infinite" }} />
                    <circle cx="359" cy="100" r="1" fill="#fff" style={{ animation: "lp-cbTwinkle 4.1s ease-in-out -0.4s infinite" }} />
                  </g>
                  <g style={{ opacity: v.sc.night, transition: "opacity .8s ease" }}>
                    <circle cx="676" cy="78" r="46" fill="#FFF3C4" opacity=".12" filter="url(#jBlur)" />
                    <circle cx="676" cy="78" r="26" fill="#FFF6D8" />
                    <circle cx="668" cy="72" r="5" fill="#EAD9A0" opacity=".6" />
                    <circle cx="684" cy="88" r="3.5" fill="#EAD9A0" opacity=".5" />
                  </g>
                  <g style={{ opacity: v.sc.sun, transition: "opacity .8s ease" }}>
                    <circle cx="128" cy="96" r="70" fill="url(#jSun)" opacity=".75" />
                    <circle cx="128" cy="96" r="30" fill="#FFF3B8" />
                  </g>
                  <g style={{ opacity: v.sc.sun, transition: "opacity .8s ease" }}>
                    <g className="lp-jCloud">
                      <g opacity=".85">
                        <circle cx="230.0" cy="70.0" r="17.6" fill="#fff" />
                        <circle cx="249.8" cy="61.2" r="22.0" fill="#fff" />
                        <circle cx="274.0" cy="70.0" r="17.6" fill="#fff" />
                        <circle cx="252.0" cy="76.6" r="17.6" fill="#fff" />
                      </g>
                      <g opacity=".85">
                        <circle cx="560.0" cy="120.0" r="12.8" fill="#fff" />
                        <circle cx="574.4" cy="113.6" r="16.0" fill="#fff" />
                        <circle cx="592.0" cy="120.0" r="12.8" fill="#fff" />
                        <circle cx="576.0" cy="124.8" r="12.8" fill="#fff" />
                      </g>
                    </g>
                  </g>
                  <path d="M0 372 C110 340 210 356 320 344 S540 332 640 350 S760 340 800 352 V420 H0Z" fill="#79A58C" />
                  <path d="M0 392 C140 372 260 384 400 376 S640 366 800 384 V420 H0Z" fill="#5F8F75" />
                  <g>
                    <circle cx="10" cy="378" r="14" fill="#4C7B63" />
                    <circle cx="44" cy="377" r="14" fill="#4C7B63" />
                    <circle cx="78" cy="375" r="20" fill="#4C7B63" />
                    <circle cx="112" cy="378" r="14" fill="#4C7B63" />
                    <circle cx="146" cy="375" r="15" fill="#4C7B63" />
                    <circle cx="180" cy="383" r="15" fill="#4C7B63" />
                    <circle cx="214" cy="374" r="15" fill="#4C7B63" />
                    <circle cx="248" cy="380" r="20" fill="#4C7B63" />
                    <circle cx="282" cy="379" r="20" fill="#4C7B63" />
                    <circle cx="316" cy="375" r="21" fill="#4C7B63" />
                    <circle cx="350" cy="377" r="21" fill="#4C7B63" />
                    <circle cx="384" cy="376" r="15" fill="#4C7B63" />
                    <circle cx="418" cy="376" r="22" fill="#4C7B63" />
                    <circle cx="452" cy="384" r="18" fill="#4C7B63" />
                    <circle cx="486" cy="375" r="15" fill="#4C7B63" />
                    <circle cx="520" cy="377" r="14" fill="#4C7B63" />
                    <circle cx="554" cy="381" r="15" fill="#4C7B63" />
                    <circle cx="588" cy="377" r="21" fill="#4C7B63" />
                    <circle cx="622" cy="380" r="14" fill="#4C7B63" />
                    <circle cx="656" cy="379" r="18" fill="#4C7B63" />
                    <circle cx="690" cy="382" r="17" fill="#4C7B63" />
                    <circle cx="724" cy="376" r="16" fill="#4C7B63" />
                    <circle cx="758" cy="379" r="21" fill="#4C7B63" />
                    <circle cx="792" cy="377" r="17" fill="#4C7B63" />
                  </g>
                  <rect x="0" y="400" width="800" height="100" fill="url(#jLawn)" />
                  <path d="M382 412 H418 L452 470 H348 Z" fill="#D8CBB1" />
                  <path d="M384 420 H416" stroke="#C4B597" strokeWidth="1.5" />
                  <path d="M378 432 H422" stroke="#C4B597" strokeWidth="1.5" />
                  <path d="M372 444 H428" stroke="#C4B597" strokeWidth="1.5" />
                  <path d="M366 456 H434" stroke="#C4B597" strokeWidth="1.5" />
                  <rect x="0" y="470" width="800" height="30" fill="#D5CDBB" />
                  <rect x="0" y="470" width="2" height="30" fill="#BFB6A2" />
                  <rect x="46" y="470" width="2" height="30" fill="#BFB6A2" />
                  <rect x="92" y="470" width="2" height="30" fill="#BFB6A2" />
                  <rect x="138" y="470" width="2" height="30" fill="#BFB6A2" />
                  <rect x="184" y="470" width="2" height="30" fill="#BFB6A2" />
                  <rect x="230" y="470" width="2" height="30" fill="#BFB6A2" />
                  <rect x="276" y="470" width="2" height="30" fill="#BFB6A2" />
                  <rect x="322" y="470" width="2" height="30" fill="#BFB6A2" />
                  <rect x="368" y="470" width="2" height="30" fill="#BFB6A2" />
                  <rect x="414" y="470" width="2" height="30" fill="#BFB6A2" />
                  <rect x="460" y="470" width="2" height="30" fill="#BFB6A2" />
                  <rect x="506" y="470" width="2" height="30" fill="#BFB6A2" />
                  <rect x="552" y="470" width="2" height="30" fill="#BFB6A2" />
                  <rect x="598" y="470" width="2" height="30" fill="#BFB6A2" />
                  <rect x="644" y="470" width="2" height="30" fill="#BFB6A2" />
                  <rect x="690" y="470" width="2" height="30" fill="#BFB6A2" />
                  <rect x="736" y="470" width="2" height="30" fill="#BFB6A2" />
                  <rect x="782" y="470" width="2" height="30" fill="#BFB6A2" />
                  <rect x="0" y="468" width="800" height="3" fill="#B3A98F" />
                  <rect x="102" y="338" width="12" height="72" rx="3" fill="#5A4130" />
                  <circle cx="108" cy="312" r="46" fill="#3E7A57" />
                  <circle cx="80.4" cy="332" r="33.12" fill="#46865F" />
                  <circle cx="136.52" cy="328" r="32.199999999999996" fill="#356C4C" />
                  <circle cx="98.8" cy="290" r="23.0" fill="#5A9A6E" opacity=".7" />
                  <rect x="706" y="340" width="12" height="72" rx="3" fill="#5A4130" />
                  <circle cx="712" cy="314" r="40" fill="#3E7A57" />
                  <circle cx="688.0" cy="334" r="28.799999999999997" fill="#46865F" />
                  <circle cx="736.8" cy="330" r="28.0" fill="#356C4C" />
                  <circle cx="704.0" cy="292" r="20.0" fill="#5A9A6E" opacity=".7" />
                  <rect x="470" y="128" width="28" height="80" fill="#7A4A35" />
                  <rect x="466" y="122" width="36" height="9" rx="2" fill="#5A3426" />
                  <rect x="250" y="222" width="300" height="188" fill="#F1EEE7" />
                  <g>
                    <rect x="258" y="222" width="2" height="188" fill="rgba(0,0,0,.05)" />
                    <rect x="272" y="222" width="2" height="188" fill="rgba(0,0,0,.05)" />
                    <rect x="286" y="222" width="2" height="188" fill="rgba(0,0,0,.05)" />
                    <rect x="300" y="222" width="2" height="188" fill="rgba(0,0,0,.05)" />
                    <rect x="314" y="222" width="2" height="188" fill="rgba(0,0,0,.05)" />
                    <rect x="328" y="222" width="2" height="188" fill="rgba(0,0,0,.05)" />
                    <rect x="342" y="222" width="2" height="188" fill="rgba(0,0,0,.05)" />
                    <rect x="356" y="222" width="2" height="188" fill="rgba(0,0,0,.05)" />
                    <rect x="370" y="222" width="2" height="188" fill="rgba(0,0,0,.05)" />
                    <rect x="384" y="222" width="2" height="188" fill="rgba(0,0,0,.05)" />
                    <rect x="398" y="222" width="2" height="188" fill="rgba(0,0,0,.05)" />
                    <rect x="412" y="222" width="2" height="188" fill="rgba(0,0,0,.05)" />
                    <rect x="426" y="222" width="2" height="188" fill="rgba(0,0,0,.05)" />
                    <rect x="440" y="222" width="2" height="188" fill="rgba(0,0,0,.05)" />
                    <rect x="454" y="222" width="2" height="188" fill="rgba(0,0,0,.05)" />
                    <rect x="468" y="222" width="2" height="188" fill="rgba(0,0,0,.05)" />
                    <rect x="482" y="222" width="2" height="188" fill="rgba(0,0,0,.05)" />
                    <rect x="496" y="222" width="2" height="188" fill="rgba(0,0,0,.05)" />
                    <rect x="510" y="222" width="2" height="188" fill="rgba(0,0,0,.05)" />
                    <rect x="524" y="222" width="2" height="188" fill="rgba(0,0,0,.05)" />
                    <rect x="538" y="222" width="2" height="188" fill="rgba(0,0,0,.05)" />
                  </g>
                  <path d="M232 232 L400 100 L568 232 Z" fill="#1E2629" />
                  <path d="M226 236 L400 96 L574 236" fill="none" stroke="#11171A" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" />
                  <path d="M258 222 L400 112 L542 222 Z" fill="#E6E1D7" />
                  <g clipPath="url(#jHouseClip)">
                    <rect x="264" y="112" width="2" height="110" fill="rgba(0,0,0,.05)" />
                    <rect x="278" y="112" width="2" height="110" fill="rgba(0,0,0,.05)" />
                    <rect x="292" y="112" width="2" height="110" fill="rgba(0,0,0,.05)" />
                    <rect x="306" y="112" width="2" height="110" fill="rgba(0,0,0,.05)" />
                    <rect x="320" y="112" width="2" height="110" fill="rgba(0,0,0,.05)" />
                    <rect x="334" y="112" width="2" height="110" fill="rgba(0,0,0,.05)" />
                    <rect x="348" y="112" width="2" height="110" fill="rgba(0,0,0,.05)" />
                    <rect x="362" y="112" width="2" height="110" fill="rgba(0,0,0,.05)" />
                    <rect x="376" y="112" width="2" height="110" fill="rgba(0,0,0,.05)" />
                    <rect x="390" y="112" width="2" height="110" fill="rgba(0,0,0,.05)" />
                    <rect x="404" y="112" width="2" height="110" fill="rgba(0,0,0,.05)" />
                    <rect x="418" y="112" width="2" height="110" fill="rgba(0,0,0,.05)" />
                    <rect x="432" y="112" width="2" height="110" fill="rgba(0,0,0,.05)" />
                    <rect x="446" y="112" width="2" height="110" fill="rgba(0,0,0,.05)" />
                    <rect x="460" y="112" width="2" height="110" fill="rgba(0,0,0,.05)" />
                    <rect x="474" y="112" width="2" height="110" fill="rgba(0,0,0,.05)" />
                    <rect x="488" y="112" width="2" height="110" fill="rgba(0,0,0,.05)" />
                    <rect x="502" y="112" width="2" height="110" fill="rgba(0,0,0,.05)" />
                    <rect x="516" y="112" width="2" height="110" fill="rgba(0,0,0,.05)" />
                    <rect x="530" y="112" width="2" height="110" fill="rgba(0,0,0,.05)" />
                  </g>
                  <path d="M310 334 H490 L480 318 H320 Z" fill="#1E2629" />
                  <rect x="310" y="334" width="180" height="6" fill="#2B3438" />
                  <rect x="326" y="340" width="7" height="70" fill="#F1EEE7" stroke="#D8D2C6" />
                  <rect x="467" y="340" width="7" height="70" fill="#F1EEE7" stroke="#D8D2C6" />
                  <rect x="318" y="404" width="164" height="8" fill="#B9AE98" />
                  <rect x="364" y="412" width="72" height="5" fill="#A89C84" />
                  <rect x="358" y="417" width="84" height="5" fill="#9A8E77" />
                  <rect x="378" y="344" width="44" height="66" rx="3" fill="#1E2629" />
                  <rect x="382" y="348" width="36" height="62" rx="2" fill="#2F4F46" />
                  <rect x="388" y="354" width="24" height="18" rx="2" fill="#0F2027" />
                  <circle cx="412" cy="382" r="2" fill="#FFD45E" />
                  <rect x="436" y="352" width="8" height="12" rx="2" fill="#2B3438" />
                  <rect x="277" y="241" width="62" height="72" rx="2" fill="#1E2629" />
                  <rect x="369" y="241" width="62" height="72" rx="2" fill="#1E2629" />
                  <rect x="461" y="241" width="62" height="72" rx="2" fill="#1E2629" />
                  <rect x="259" y="341" width="60" height="64" rx="2" fill="#1E2629" />
                  <rect x="481" y="341" width="60" height="64" rx="2" fill="#1E2629" />
                  <circle cx="400" cy="178" r="25" fill="#1E2629" />
                  <ellipse cx="262" cy="406" rx="22" ry="14" fill="#3F7553" />
                  <ellipse cx="300" cy="406" rx="16" ry="14" fill="#4A8560" />
                  <ellipse cx="500" cy="406" rx="16" ry="14" fill="#4A8560" />
                  <ellipse cx="540" cy="406" rx="22" ry="14" fill="#3F7553" />
                  <path d="M16 448 v-22 l4 -5 l4 5 v22 z" fill="#F4F1EA" />
                  <path d="M30 448 v-22 l4 -5 l4 5 v22 z" fill="#F4F1EA" />
                  <path d="M44 448 v-22 l4 -5 l4 5 v22 z" fill="#F4F1EA" />
                  <path d="M58 448 v-22 l4 -5 l4 5 v22 z" fill="#F4F1EA" />
                  <path d="M72 448 v-22 l4 -5 l4 5 v22 z" fill="#F4F1EA" />
                  <path d="M86 448 v-22 l4 -5 l4 5 v22 z" fill="#F4F1EA" />
                  <path d="M100 448 v-22 l4 -5 l4 5 v22 z" fill="#F4F1EA" />
                  <path d="M114 448 v-22 l4 -5 l4 5 v22 z" fill="#F4F1EA" />
                  <path d="M128 448 v-22 l4 -5 l4 5 v22 z" fill="#F4F1EA" />
                  <path d="M142 448 v-22 l4 -5 l4 5 v22 z" fill="#F4F1EA" />
                  <path d="M156 448 v-22 l4 -5 l4 5 v22 z" fill="#F4F1EA" />
                  <path d="M170 448 v-22 l4 -5 l4 5 v22 z" fill="#F4F1EA" />
                  <path d="M184 448 v-22 l4 -5 l4 5 v22 z" fill="#F4F1EA" />
                  <path d="M198 448 v-22 l4 -5 l4 5 v22 z" fill="#F4F1EA" />
                  <path d="M212 448 v-22 l4 -5 l4 5 v22 z" fill="#F4F1EA" />
                  <path d="M226 448 v-22 l4 -5 l4 5 v22 z" fill="#F4F1EA" />
                  <path d="M240 448 v-22 l4 -5 l4 5 v22 z" fill="#F4F1EA" />
                  <path d="M254 448 v-22 l4 -5 l4 5 v22 z" fill="#F4F1EA" />
                  <path d="M268 448 v-22 l4 -5 l4 5 v22 z" fill="#F4F1EA" />
                  <path d="M282 448 v-22 l4 -5 l4 5 v22 z" fill="#F4F1EA" />
                  <path d="M296 448 v-22 l4 -5 l4 5 v22 z" fill="#F4F1EA" />
                  <path d="M310 448 v-22 l4 -5 l4 5 v22 z" fill="#F4F1EA" />
                  <path d="M324 448 v-22 l4 -5 l4 5 v22 z" fill="#F4F1EA" />
                  <path d="M470 448 v-22 l4 -5 l4 5 v22 z" fill="#F4F1EA" />
                  <path d="M484 448 v-22 l4 -5 l4 5 v22 z" fill="#F4F1EA" />
                  <path d="M498 448 v-22 l4 -5 l4 5 v22 z" fill="#F4F1EA" />
                  <path d="M512 448 v-22 l4 -5 l4 5 v22 z" fill="#F4F1EA" />
                  <path d="M526 448 v-22 l4 -5 l4 5 v22 z" fill="#F4F1EA" />
                  <path d="M540 448 v-22 l4 -5 l4 5 v22 z" fill="#F4F1EA" />
                  <path d="M554 448 v-22 l4 -5 l4 5 v22 z" fill="#F4F1EA" />
                  <path d="M568 448 v-22 l4 -5 l4 5 v22 z" fill="#F4F1EA" />
                  <path d="M582 448 v-22 l4 -5 l4 5 v22 z" fill="#F4F1EA" />
                  <path d="M596 448 v-22 l4 -5 l4 5 v22 z" fill="#F4F1EA" />
                  <path d="M610 448 v-22 l4 -5 l4 5 v22 z" fill="#F4F1EA" />
                  <path d="M624 448 v-22 l4 -5 l4 5 v22 z" fill="#F4F1EA" />
                  <path d="M638 448 v-22 l4 -5 l4 5 v22 z" fill="#F4F1EA" />
                  <path d="M652 448 v-22 l4 -5 l4 5 v22 z" fill="#F4F1EA" />
                  <path d="M666 448 v-22 l4 -5 l4 5 v22 z" fill="#F4F1EA" />
                  <path d="M680 448 v-22 l4 -5 l4 5 v22 z" fill="#F4F1EA" />
                  <path d="M694 448 v-22 l4 -5 l4 5 v22 z" fill="#F4F1EA" />
                  <path d="M708 448 v-22 l4 -5 l4 5 v22 z" fill="#F4F1EA" />
                  <path d="M722 448 v-22 l4 -5 l4 5 v22 z" fill="#F4F1EA" />
                  <path d="M736 448 v-22 l4 -5 l4 5 v22 z" fill="#F4F1EA" />
                  <path d="M750 448 v-22 l4 -5 l4 5 v22 z" fill="#F4F1EA" />
                  <path d="M764 448 v-22 l4 -5 l4 5 v22 z" fill="#F4F1EA" />
                  <path d="M778 448 v-22 l4 -5 l4 5 v22 z" fill="#F4F1EA" />
                  <rect x="10" y="432" width="326" height="4" fill="#F4F1EA" />
                  <rect x="466" y="432" width="330" height="4" fill="#F4F1EA" />
                  <rect x="624" y="426" width="4" height="44" fill="#3B2E25" />
                  <path d="M612 412 h28 v14 h-28 z" fill="#2F5D8C" />
                  <path d="M612 412 a14 8 0 0 1 28 0" fill="#3A6FA3" />
                  <rect x="636" y="404" width="3" height="12" fill="#E5484D" />
                  <circle cx="440" cy="352" r="3" fill="#6B7A7E" />
                  <rect x="0" y="0" width="800" height="500" fill="#06171D" style={{ opacity: v.sc.tint, transition: "opacity .8s ease" }} />
                  <g style={{ opacity: v.sc.wDark, transition: "opacity .8s ease" }}>
                    <rect x="282" y="246" width="52" height="62" fill="#2A3A40" />
                    <rect x="282" y="252" width="52" height="2" fill="rgba(255,255,255,.12)" />
                    <rect x="282" y="259" width="52" height="2" fill="rgba(255,255,255,.12)" />
                    <rect x="282" y="266" width="52" height="2" fill="rgba(255,255,255,.12)" />
                    <rect x="282" y="273" width="52" height="2" fill="rgba(255,255,255,.12)" />
                    <rect x="282" y="280" width="52" height="2" fill="rgba(255,255,255,.12)" />
                    <rect x="282" y="287" width="52" height="2" fill="rgba(255,255,255,.12)" />
                    <rect x="282" y="294" width="52" height="2" fill="rgba(255,255,255,.12)" />
                    <rect x="282" y="301" width="52" height="2" fill="rgba(255,255,255,.12)" />
                    <rect x="374" y="246" width="52" height="62" fill="#2A3A40" />
                    <rect x="374" y="252" width="52" height="2" fill="rgba(255,255,255,.12)" />
                    <rect x="374" y="259" width="52" height="2" fill="rgba(255,255,255,.12)" />
                    <rect x="374" y="266" width="52" height="2" fill="rgba(255,255,255,.12)" />
                    <rect x="374" y="273" width="52" height="2" fill="rgba(255,255,255,.12)" />
                    <rect x="374" y="280" width="52" height="2" fill="rgba(255,255,255,.12)" />
                    <rect x="374" y="287" width="52" height="2" fill="rgba(255,255,255,.12)" />
                    <rect x="374" y="294" width="52" height="2" fill="rgba(255,255,255,.12)" />
                    <rect x="374" y="301" width="52" height="2" fill="rgba(255,255,255,.12)" />
                    <rect x="466" y="246" width="52" height="62" fill="#2A3A40" />
                    <rect x="466" y="252" width="52" height="2" fill="rgba(255,255,255,.12)" />
                    <rect x="466" y="259" width="52" height="2" fill="rgba(255,255,255,.12)" />
                    <rect x="466" y="266" width="52" height="2" fill="rgba(255,255,255,.12)" />
                    <rect x="466" y="273" width="52" height="2" fill="rgba(255,255,255,.12)" />
                    <rect x="466" y="280" width="52" height="2" fill="rgba(255,255,255,.12)" />
                    <rect x="466" y="287" width="52" height="2" fill="rgba(255,255,255,.12)" />
                    <rect x="466" y="294" width="52" height="2" fill="rgba(255,255,255,.12)" />
                    <rect x="466" y="301" width="52" height="2" fill="rgba(255,255,255,.12)" />
                    <rect x="264" y="346" width="50" height="54" fill="#2A3A40" />
                    <rect x="264" y="352" width="50" height="2" fill="rgba(255,255,255,.12)" />
                    <rect x="264" y="359" width="50" height="2" fill="rgba(255,255,255,.12)" />
                    <rect x="264" y="366" width="50" height="2" fill="rgba(255,255,255,.12)" />
                    <rect x="264" y="373" width="50" height="2" fill="rgba(255,255,255,.12)" />
                    <rect x="264" y="380" width="50" height="2" fill="rgba(255,255,255,.12)" />
                    <rect x="264" y="387" width="50" height="2" fill="rgba(255,255,255,.12)" />
                    <rect x="264" y="394" width="50" height="2" fill="rgba(255,255,255,.12)" />
                    <rect x="486" y="346" width="50" height="54" fill="#2A3A40" />
                    <rect x="486" y="352" width="50" height="2" fill="rgba(255,255,255,.12)" />
                    <rect x="486" y="359" width="50" height="2" fill="rgba(255,255,255,.12)" />
                    <rect x="486" y="366" width="50" height="2" fill="rgba(255,255,255,.12)" />
                    <rect x="486" y="373" width="50" height="2" fill="rgba(255,255,255,.12)" />
                    <rect x="486" y="380" width="50" height="2" fill="rgba(255,255,255,.12)" />
                    <rect x="486" y="387" width="50" height="2" fill="rgba(255,255,255,.12)" />
                    <rect x="486" y="394" width="50" height="2" fill="rgba(255,255,255,.12)" />
                    <circle cx="400" cy="178" r="20" fill="#2A3A40" />
                  </g>
                  <g style={{ opacity: v.sc.wOpen, transition: "opacity .8s ease" }}>
                    <rect x="282" y="246" width="52" height="62" fill="#4FD1A1" className="lp-jOpen" />
                    <rect x="284" y="248" width="48" height="58" fill="none" stroke="#4FD1A1" strokeWidth="2.5" strokeDasharray="6 4" />
                    <rect x="374" y="246" width="52" height="62" fill="#4FD1A1" className="lp-jOpen" />
                    <rect x="376" y="248" width="48" height="58" fill="none" stroke="#4FD1A1" strokeWidth="2.5" strokeDasharray="6 4" />
                    <rect x="466" y="246" width="52" height="62" fill="#4FD1A1" className="lp-jOpen" />
                    <rect x="468" y="248" width="48" height="58" fill="none" stroke="#4FD1A1" strokeWidth="2.5" strokeDasharray="6 4" />
                    <rect x="264" y="346" width="50" height="54" fill="#4FD1A1" className="lp-jOpen" />
                    <rect x="266" y="348" width="46" height="50" fill="none" stroke="#4FD1A1" strokeWidth="2.5" strokeDasharray="6 4" />
                    <rect x="486" y="346" width="50" height="54" fill="#4FD1A1" className="lp-jOpen" />
                    <rect x="488" y="348" width="46" height="50" fill="none" stroke="#4FD1A1" strokeWidth="2.5" strokeDasharray="6 4" />
                    <circle cx="400" cy="178" r="20" fill="#4FD1A1" className="lp-jOpen" />
                    <circle cx="400" cy="178" r="18" fill="none" stroke="#4FD1A1" strokeWidth="2.5" strokeDasharray="5 4" />
                  </g>
                  <g style={{ opacity: v.sc.wLit, transition: "opacity .8s ease" }}>
                    <g className={lpc(v.sc.seq)} style={{ animationDelay: "0.0s" }}>
                      <rect x="274" y="238" width="68" height="78" rx="8" fill="#FFD45E" opacity=".55" filter="url(#jBlur)" />
                      <rect x="282" y="246" width="52" height="62" fill="url(#jLit)" />
                      <circle cx="301.76" cy="277.0" r="6.24" fill="rgba(110,60,15,.55)" />
                      <path d="M288.2 308.0C288.2 288.2 315.3 288.2 315.3 308.0Z" fill="rgba(110,60,15,.55)" />
                    </g>
                    <g className={lpc(v.sc.seq)} style={{ animationDelay: "0.5s" }}>
                      <rect x="366" y="238" width="68" height="78" rx="8" fill="#FFD45E" opacity=".55" filter="url(#jBlur)" />
                      <rect x="374" y="246" width="52" height="62" fill="url(#jLit)" />
                      <rect x="405.2" y="293.12" width="11.44" height="14.879999999999999" fill="rgba(110,60,15,.6)" />
                      <ellipse cx="408.32" cy="285.68" rx="5.72" ry="9.299999999999999" fill="rgba(60,90,30,.55)" />
                      <ellipse cx="415.6" cy="283.2" rx="4.68" ry="10.540000000000001" fill="rgba(60,90,30,.5)" />
                    </g>
                    <g className={lpc(v.sc.seq)} style={{ animationDelay: "0.9s" }}>
                      <rect x="458" y="238" width="68" height="78" rx="8" fill="#FFD45E" opacity=".55" filter="url(#jBlur)" />
                      <rect x="466" y="246" width="52" height="62" fill="url(#jLit)" />
                      <path d="M466 246h13.5q-4.2 31.0 0 62.0h-13.5z" fill="rgba(196,110,52,.6)" />
                      <path d="M518 246h-13.5q4.2 31.0 0 62.0h13.5z" fill="rgba(196,110,52,.6)" />
                    </g>
                    <g className={lpc(v.sc.seq)} style={{ animationDelay: "1.4s" }}>
                      <rect x="256" y="338" width="66" height="70" rx="8" fill="#FFD45E" opacity=".55" filter="url(#jBlur)" />
                      <rect x="264" y="346" width="50" height="54" fill="url(#jLit)" />
                      <path d="M271.5 368.7h13.0l-2.5 -7.6h-8.0z" fill="rgba(110,60,15,.55)" />
                      <rect x="277.5" y="368.68" width="1.5" height="31.319999999999997" fill="rgba(110,60,15,.55)" />
                    </g>
                    <g className={lpc(v.sc.seq)} style={{ animationDelay: "1.8s" }}>
                      <rect x="478" y="338" width="66" height="70" rx="8" fill="#FFD45E" opacity=".55" filter="url(#jBlur)" />
                      <rect x="486" y="346" width="50" height="54" fill="url(#jLit)" />
                      <circle cx="505.0" cy="373.0" r="6.0" fill="rgba(110,60,15,.55)" />
                      <path d="M492.0 400.0C492.0 382.7 518.0 382.7 518.0 400.0Z" fill="rgba(110,60,15,.55)" />
                    </g>
                    <g className={lpc(v.sc.seq)} style={{ animationDelay: "2.3s" }}>
                      <circle cx="400" cy="178" r="28" fill="#FFD45E" opacity=".55" filter="url(#jBlur)" />
                      <circle cx="400" cy="178" r="20" fill="url(#jLit)" />
                    </g>
                  </g>
                  <path d="M308.0 246v62M282 277.0h52" stroke="#1E2629" strokeWidth="3" />
                  <path d="M400.0 246v62M374 277.0h52" stroke="#1E2629" strokeWidth="3" />
                  <path d="M492.0 246v62M466 277.0h52" stroke="#1E2629" strokeWidth="3" />
                  <path d="M289.0 346v54M264 373.0h50" stroke="#1E2629" strokeWidth="3" />
                  <path d="M511.0 346v54M486 373.0h50" stroke="#1E2629" strokeWidth="3" />
                  <path d="M400 158v40M380 178h40" stroke="#1E2629" strokeWidth="3" />
                  <g style={{ opacity: v.sc.wLit, transition: "opacity .8s ease" }}>
                    <ellipse cx="400" cy="440" rx="260" ry="38" fill="url(#jPool)" />
                    <circle cx="440" cy="350" r="30" fill="url(#jBulb)" />
                    <circle cx="440" cy="352" r="4" fill="#FFF2C4" />
                  </g>
                  <g>
                    <rect x="146" y="352" width="7" height="60" fill="#5A4130" />
                    <rect x="70" y="316" width="160" height="42" rx="7" filter="url(#jShadow)" style={{ fill: v.sc.signBg, transition: "fill .6s ease" }} />
                    <text x="150" y="343" textAnchor="middle" fontSize="15" fontWeight="800" letterSpacing=".06em" style={{ fill: v.sc.signFg, fontFamily: "var(--font-head), sans-serif" }}>{v.sc.sign}
                    </text>
                  </g>
                  <g style={{ opacity: v.sc.p1, transition: "opacity .8s ease" }}>
                    <g>
                      <path d="M344 437 l-4 -15 M344 437 l2 -19 M344 437 l6 -13" stroke="#4E7A3E" strokeWidth="2" strokeLinecap="round" />
                      <path d="M266 424 l-4 -15 M266 424 l2 -19 M266 424 l6 -13" stroke="#4E7A3E" strokeWidth="2" strokeLinecap="round" />
                      <path d="M451 463 l-4 -16 M451 463 l2 -20 M451 463 l6 -14" stroke="#4E7A3E" strokeWidth="2" strokeLinecap="round" />
                      <path d="M782 424 l-4 -11 M782 424 l2 -15 M782 424 l6 -9" stroke="#4E7A3E" strokeWidth="2" strokeLinecap="round" />
                      <path d="M403 426 l-4 -14 M403 426 l2 -18 M403 426 l6 -12" stroke="#4E7A3E" strokeWidth="2" strokeLinecap="round" />
                      <path d="M334 425 l-4 -11 M334 425 l2 -15 M334 425 l6 -9" stroke="#4E7A3E" strokeWidth="2" strokeLinecap="round" />
                      <path d="M147 443 l-4 -12 M147 443 l2 -16 M147 443 l6 -10" stroke="#4E7A3E" strokeWidth="2" strokeLinecap="round" />
                      <path d="M51 457 l-4 -10 M51 457 l2 -14 M51 457 l6 -8" stroke="#4E7A3E" strokeWidth="2" strokeLinecap="round" />
                      <path d="M293 464 l-4 -11 M293 464 l2 -15 M293 464 l6 -9" stroke="#4E7A3E" strokeWidth="2" strokeLinecap="round" />
                      <path d="M125 440 l-4 -13 M125 440 l2 -17 M125 440 l6 -11" stroke="#4E7A3E" strokeWidth="2" strokeLinecap="round" />
                      <path d="M291 425 l-4 -16 M291 425 l2 -20 M291 425 l6 -14" stroke="#4E7A3E" strokeWidth="2" strokeLinecap="round" />
                      <path d="M433 436 l-4 -15 M433 436 l2 -19 M433 436 l6 -13" stroke="#4E7A3E" strokeWidth="2" strokeLinecap="round" />
                      <path d="M542 443 l-4 -15 M542 443 l2 -19 M542 443 l6 -13" stroke="#4E7A3E" strokeWidth="2" strokeLinecap="round" />
                      <path d="M332 457 l-4 -16 M332 457 l2 -20 M332 457 l6 -14" stroke="#4E7A3E" strokeWidth="2" strokeLinecap="round" />
                      <path d="M649 440 l-4 -12 M649 440 l2 -16 M649 440 l6 -10" stroke="#4E7A3E" strokeWidth="2" strokeLinecap="round" />
                      <path d="M86 465 l-4 -10 M86 465 l2 -14 M86 465 l6 -8" stroke="#4E7A3E" strokeWidth="2" strokeLinecap="round" />
                      <path d="M294 450 l-4 -10 M294 450 l2 -14 M294 450 l6 -8" stroke="#4E7A3E" strokeWidth="2" strokeLinecap="round" />
                      <path d="M704 457 l-4 -12 M704 457 l2 -16 M704 457 l6 -10" stroke="#4E7A3E" strokeWidth="2" strokeLinecap="round" />
                      <path d="M594 434 l-4 -12 M594 434 l2 -16 M594 434 l6 -10" stroke="#4E7A3E" strokeWidth="2" strokeLinecap="round" />
                      <path d="M674 462 l-4 -14 M674 462 l2 -18 M674 462 l6 -12" stroke="#4E7A3E" strokeWidth="2" strokeLinecap="round" />
                      <path d="M29 453 l-4 -11 M29 453 l2 -15 M29 453 l6 -9" stroke="#4E7A3E" strokeWidth="2" strokeLinecap="round" />
                      <path d="M424 441 l-4 -11 M424 441 l2 -15 M424 441 l6 -9" stroke="#4E7A3E" strokeWidth="2" strokeLinecap="round" />
                      <path d="M35 461 l-4 -16 M35 461 l2 -20 M35 461 l6 -14" stroke="#4E7A3E" strokeWidth="2" strokeLinecap="round" />
                      <path d="M282 427 l-4 -16 M282 427 l2 -20 M282 427 l6 -14" stroke="#4E7A3E" strokeWidth="2" strokeLinecap="round" />
                      <path d="M154 462 l-4 -10 M154 462 l2 -14 M154 462 l6 -8" stroke="#4E7A3E" strokeWidth="2" strokeLinecap="round" />
                      <path d="M654 419 l-4 -13 M654 419 l2 -17 M654 419 l6 -11" stroke="#4E7A3E" strokeWidth="2" strokeLinecap="round" />
                      <path d="M121 452 l-4 -14 M121 452 l2 -18 M121 452 l6 -12" stroke="#4E7A3E" strokeWidth="2" strokeLinecap="round" />
                      <path d="M680 452 l-4 -16 M680 452 l2 -20 M680 452 l6 -14" stroke="#4E7A3E" strokeWidth="2" strokeLinecap="round" />
                      <path d="M387 416 l-4 -15 M387 416 l2 -19 M387 416 l6 -13" stroke="#4E7A3E" strokeWidth="2" strokeLinecap="round" />
                      <path d="M212 424 l-4 -16 M212 424 l2 -20 M212 424 l6 -14" stroke="#4E7A3E" strokeWidth="2" strokeLinecap="round" />
                      <path d="M496 428 l-4 -11 M496 428 l2 -15 M496 428 l6 -9" stroke="#4E7A3E" strokeWidth="2" strokeLinecap="round" />
                      <path d="M741 412 l-4 -16 M741 412 l2 -20 M741 412 l6 -14" stroke="#4E7A3E" strokeWidth="2" strokeLinecap="round" />
                      <path d="M493 446 l-4 -15 M493 446 l2 -19 M493 446 l6 -13" stroke="#4E7A3E" strokeWidth="2" strokeLinecap="round" />
                      <path d="M47 423 l-4 -11 M47 423 l2 -15 M47 423 l6 -9" stroke="#4E7A3E" strokeWidth="2" strokeLinecap="round" />
                      <path d="M288 461 l-4 -12 M288 461 l2 -16 M288 461 l6 -10" stroke="#4E7A3E" strokeWidth="2" strokeLinecap="round" />
                      <path d="M562 456 l-4 -14 M562 456 l2 -18 M562 456 l6 -12" stroke="#4E7A3E" strokeWidth="2" strokeLinecap="round" />
                      <path d="M522 451 l-4 -16 M522 451 l2 -20 M522 451 l6 -14" stroke="#4E7A3E" strokeWidth="2" strokeLinecap="round" />
                      <path d="M173 437 l-4 -16 M173 437 l2 -20 M173 437 l6 -14" stroke="#4E7A3E" strokeWidth="2" strokeLinecap="round" />
                      <path d="M726 426 l-4 -10 M726 426 l2 -14 M726 426 l6 -8" stroke="#4E7A3E" strokeWidth="2" strokeLinecap="round" />
                      <path d="M430 458 l-4 -13 M430 458 l2 -17 M430 458 l6 -11" stroke="#4E7A3E" strokeWidth="2" strokeLinecap="round" />
                      <path d="M143 440 l-4 -13 M143 440 l2 -17 M143 440 l6 -11" stroke="#4E7A3E" strokeWidth="2" strokeLinecap="round" />
                      <path d="M211 452 l-4 -10 M211 452 l2 -14 M211 452 l6 -8" stroke="#4E7A3E" strokeWidth="2" strokeLinecap="round" />
                      <path d="M395 447 l-4 -14 M395 447 l2 -18 M395 447 l6 -12" stroke="#4E7A3E" strokeWidth="2" strokeLinecap="round" />
                      <path d="M678 444 l-4 -16 M678 444 l2 -20 M678 444 l6 -14" stroke="#4E7A3E" strokeWidth="2" strokeLinecap="round" />
                      <path d="M361 441 l-4 -12 M361 441 l2 -16 M361 441 l6 -10" stroke="#4E7A3E" strokeWidth="2" strokeLinecap="round" />
                      <path d="M676 425 l-4 -10 M676 425 l2 -14 M676 425 l6 -8" stroke="#4E7A3E" strokeWidth="2" strokeLinecap="round" />
                    </g>
                    <g>
                      <circle cx="400" cy="262" r="196" fill="none" stroke="#4FD1A1" strokeWidth="2" strokeDasharray="4 10" className="lp-jSpin" />
                      <g className="lp-jScanBeam" clipPath="url(#jHouseClip)">
                        <rect x="244" y="96" width="312" height="40" fill="url(#jScan)" />
                      </g>
                      <path d="M232 104 v-20 h20" stroke="#4FD1A1" strokeWidth="4" fill="none" strokeLinecap="round" />
                      <path d="M568 104 v-20 h-20" stroke="#4FD1A1" strokeWidth="4" fill="none" strokeLinecap="round" />
                      <path d="M232 420 v20 h20" stroke="#4FD1A1" strokeWidth="4" fill="none" strokeLinecap="round" />
                      <path d="M568 420 v20 h-20" stroke="#4FD1A1" strokeWidth="4" fill="none" strokeLinecap="round" />
                    </g>
                  </g>
                  <g style={{ opacity: v.sc.p2, transition: "opacity .8s ease" }}>
                    <g>
                      <path d="M90 312 l40 -20 l6 12 l-40 20z" fill="#FFD45E" />
                      <text x="112" y="312" fontSize="9" fontWeight="800" fill="#4A3300" transform="rotate(-27 112 312)" style={{ fontFamily: "var(--font-body), sans-serif" }}>{"SIGNED"}
                      </text>
                    </g>
                    <g className="lp-jSwing">
                      <circle cx="404" cy="386" r="9" fill="none" stroke="#FFD45E" strokeWidth="3" />
                      <path d="M404 395v14l5-3M404 402l5-3" stroke="#FFD45E" strokeWidth="3" fill="none" strokeLinecap="round" />
                    </g>
                  </g>
                  <g style={{ opacity: v.sc.p3, transition: "opacity .8s ease" }}>
                    <path d="M262 70 C340 60 248.000000 197.000000 308.000000 277.000000" stroke="#4FD1A1" strokeWidth="2" fill="none" strokeDasharray="3 7" className="lp-jFlow" opacity=".9" />
                    <circle cx="308.0" cy="277.0" r="5" fill="#4FD1A1" className="lp-jPing" />
                    <path d="M262 76 C340 70 340.000000 197.000000 400.000000 277.000000" stroke="#4FD1A1" strokeWidth="2" fill="none" strokeDasharray="3 7" className="lp-jFlow" opacity=".9" />
                    <circle cx="400.0" cy="277.0" r="5" fill="#4FD1A1" className="lp-jPing" />
                    <path d="M262 82 C340 80 432.000000 197.000000 492.000000 277.000000" stroke="#4FD1A1" strokeWidth="2" fill="none" strokeDasharray="3 7" className="lp-jFlow" opacity=".9" />
                    <circle cx="492.0" cy="277.0" r="5" fill="#4FD1A1" className="lp-jPing" />
                    <path d="M262 88 C340 90 229.000000 293.000000 289.000000 373.000000" stroke="#4FD1A1" strokeWidth="2" fill="none" strokeDasharray="3 7" className="lp-jFlow" opacity=".9" />
                    <circle cx="289.0" cy="373.0" r="5" fill="#4FD1A1" className="lp-jPing" />
                    <path d="M262 94 C340 100 451.000000 293.000000 511.000000 373.000000" stroke="#4FD1A1" strokeWidth="2" fill="none" strokeDasharray="3 7" className="lp-jFlow" opacity=".9" />
                    <circle cx="511.0" cy="373.0" r="5" fill="#4FD1A1" className="lp-jPing" />
                    <path d="M262 100 C340 110 340.000000 98.000000 400.000000 178.000000" stroke="#4FD1A1" strokeWidth="2" fill="none" strokeDasharray="3 7" className="lp-jFlow" opacity=".9" />
                    <circle cx="400" cy="178" r="5" fill="#4FD1A1" className="lp-jPing" />
                  </g>
                  <g style={{ opacity: v.sc.p4, transition: "opacity .8s ease" }}>
                    <g transform="translate(-34 0)">
                      <rect x="560" y="404" width="150" height="64" rx="6" fill="#F6F8F7" />
                      <text x="635" y="432" textAnchor="middle" fontSize="13" fontWeight="800" fill="#0B6E4F" letterSpacing=".06em" style={{ fontFamily: "var(--font-head), sans-serif" }}>{"MOVE-IN DAY"}
                      </text>
                      <text x="635" y="450" textAnchor="middle" fontSize="10" fontWeight="700" fill="#5E6E73" style={{ fontFamily: "var(--font-body), sans-serif" }}>{"418 Pine St · Dec 20"}
                      </text>
                      <path d="M710 418 h36 l20 22 v28 h-56z" fill="#4FD1A1" />
                      <rect x="718" y="424" width="24" height="16" rx="2" fill="#C9F0E2" />
                      <circle cx="590" cy="470" r="11" fill="#13201F" />
                      <circle cx="590" cy="470" r="4" fill="#9AA" />
                      <circle cx="736" cy="470" r="11" fill="#13201F" />
                      <circle cx="736" cy="470" r="4" fill="#9AA" />
                      <path d="M560 440 L520 470 H560Z" fill="#BFB6A2" />
                      <rect x="762" y="452" width="5" height="6" fill="#FFF2C4" />
                    </g>
                    <rect x="470" y="440" width="22" height="18" fill="#C9965E" />
                    <rect x="474" y="426" width="18" height="14" fill="#B98A5A" />
                    <path d="M470 449h22M481 440v18" stroke="#8C6440" strokeWidth="1.2" />
                    <rect x="300" y="446" width="20" height="16" fill="#C9965E" />
                    <g transform="translate(400 470)">
                      <g className="lp-jWalkIn" style={{ animationDelay: "0s" }}>
                        <circle cx="0" cy="-26" r="4.5" fill="#1E2629" />
                        <path d="M-5 -20h10l2 11h-2.5l-.5 9h-2.5l-1.5 -7l-1.5 7h-2.5l-.5 -9h-2.5z" fill="#1E2629" />
                        <rect x="-9" y="-19" width="11" height="9" fill="#C9965E" />
                      </g>
                      <g className="lp-jWalkIn" style={{ animationDelay: "-2s" }}>
                        <circle cx="0" cy="-26" r="4.5" fill="#2F5D8C" />
                        <path d="M-5 -20h10l2 11h-2.5l-.5 9h-2.5l-1.5 -7l-1.5 7h-2.5l-.5 -9h-2.5z" fill="#2F5D8C" />
                      </g>
                      <g className="lp-jWalkIn" style={{ animationDelay: "-4s" }}>
                        <circle cx="0" cy="-26" r="4.5" fill="#7A2E2E" />
                        <path d="M-5 -20h10l2 11h-2.5l-.5 9h-2.5l-1.5 -7l-1.5 7h-2.5l-.5 -9h-2.5z" fill="#7A2E2E" />
                        <rect x="-9" y="-19" width="11" height="9" fill="#C9965E" />
                      </g>
                    </g>
                    <circle cx="318" cy="340" r="3" fill="#FFD45E" className="lp-jTwink" style={{ animationDelay: "0.0s" }} />
                    <circle cx="331" cy="344" r="3" fill="#FF8A65" className="lp-jTwink" style={{ animationDelay: "0.2s" }} />
                    <circle cx="344" cy="340" r="3" fill="#4FD1A1" className="lp-jTwink" style={{ animationDelay: "0.4s" }} />
                    <circle cx="357" cy="344" r="3" fill="#FFD45E" className="lp-jTwink" style={{ animationDelay: "0.6s" }} />
                    <circle cx="370" cy="340" r="3" fill="#FF8A65" className="lp-jTwink" style={{ animationDelay: "0.8s" }} />
                    <circle cx="383" cy="344" r="3" fill="#4FD1A1" className="lp-jTwink" style={{ animationDelay: "1.0s" }} />
                    <circle cx="396" cy="340" r="3" fill="#FFD45E" className="lp-jTwink" style={{ animationDelay: "1.2s" }} />
                    <circle cx="409" cy="344" r="3" fill="#FF8A65" className="lp-jTwink" style={{ animationDelay: "1.4s" }} />
                    <circle cx="422" cy="340" r="3" fill="#4FD1A1" className="lp-jTwink" style={{ animationDelay: "1.6s" }} />
                    <circle cx="435" cy="344" r="3" fill="#FFD45E" className="lp-jTwink" style={{ animationDelay: "1.8s" }} />
                    <circle cx="448" cy="340" r="3" fill="#FF8A65" className="lp-jTwink" style={{ animationDelay: "2.0s" }} />
                    <circle cx="461" cy="344" r="3" fill="#4FD1A1" className="lp-jTwink" style={{ animationDelay: "2.2s" }} />
                    <circle cx="474" cy="340" r="3" fill="#FFD45E" className="lp-jTwink" style={{ animationDelay: "2.4s" }} />
                    <circle cx="487" cy="344" r="3" fill="#FF8A65" className="lp-jTwink" style={{ animationDelay: "2.6s" }} />
                    <path d="M316 340 Q400 352 484 340" stroke="#2B3438" strokeWidth="1" fill="none" />
                    <rect x="380" y="408" width="40" height="6" rx="2" fill="#C0563D" />
                  </g>
                  <g style={{ opacity: v.sc.p5, transition: "opacity .8s ease" }}>
                    <g>
                      <g className="lp-jCoin" transform="translate(308 277)" style={{ animationDelay: "0.0s" }}>
                        <circle cx="0" cy="0" r="11" fill="#FFD45E" stroke="#E2B93B" strokeWidth="2" />
                        <text x="0" y="4" textAnchor="middle" fontSize="12" fontWeight="800" fill="#6C4A00" style={{ fontFamily: "var(--font-head), sans-serif" }}>{"$"}
                        </text>
                      </g>
                      <g className="lp-jCoin" transform="translate(400 277)" style={{ animationDelay: "0.6s" }}>
                        <circle cx="0" cy="0" r="11" fill="#FFD45E" stroke="#E2B93B" strokeWidth="2" />
                        <text x="0" y="4" textAnchor="middle" fontSize="12" fontWeight="800" fill="#6C4A00" style={{ fontFamily: "var(--font-head), sans-serif" }}>{"$"}
                        </text>
                      </g>
                      <g className="lp-jCoin" transform="translate(492 277)" style={{ animationDelay: "1.1s" }}>
                        <circle cx="0" cy="0" r="11" fill="#FFD45E" stroke="#E2B93B" strokeWidth="2" />
                        <text x="0" y="4" textAnchor="middle" fontSize="12" fontWeight="800" fill="#6C4A00" style={{ fontFamily: "var(--font-head), sans-serif" }}>{"$"}
                        </text>
                      </g>
                      <g className="lp-jCoin" transform="translate(289 373)" style={{ animationDelay: "1.7s" }}>
                        <circle cx="0" cy="0" r="11" fill="#FFD45E" stroke="#E2B93B" strokeWidth="2" />
                        <text x="0" y="4" textAnchor="middle" fontSize="12" fontWeight="800" fill="#6C4A00" style={{ fontFamily: "var(--font-head), sans-serif" }}>{"$"}
                        </text>
                      </g>
                      <g className="lp-jCoin" transform="translate(511 373)" style={{ animationDelay: "2.2s" }}>
                        <circle cx="0" cy="0" r="11" fill="#FFD45E" stroke="#E2B93B" strokeWidth="2" />
                        <text x="0" y="4" textAnchor="middle" fontSize="12" fontWeight="800" fill="#6C4A00" style={{ fontFamily: "var(--font-head), sans-serif" }}>{"$"}
                        </text>
                      </g>
                      <g className="lp-jCoin" transform="translate(400 178)" style={{ animationDelay: "2.8s" }}>
                        <circle cx="0" cy="0" r="11" fill="#FFD45E" stroke="#E2B93B" strokeWidth="2" />
                        <text x="0" y="4" textAnchor="middle" fontSize="12" fontWeight="800" fill="#6C4A00" style={{ fontFamily: "var(--font-head), sans-serif" }}>{"$"}
                        </text>
                      </g>
                    </g>
                    <circle cx="484" cy="118" r="9" fill="#C9DADA" opacity=".35" className="lp-jSmoke" style={{ animationDelay: "0s" }} />
                    <circle cx="484" cy="118" r="9" fill="#C9DADA" opacity=".35" className="lp-jSmoke" style={{ animationDelay: "1s" }} />
                    <circle cx="484" cy="118" r="9" fill="#C9DADA" opacity=".35" className="lp-jSmoke" style={{ animationDelay: "2s" }} />
                    <circle cx="759" cy="395" r="2" fill="#FFF3A8" className="lp-jFly" style={{ animationDelay: "-0.9s" }} />
                    <circle cx="419" cy="391" r="2" fill="#FFF3A8" className="lp-jFly" style={{ animationDelay: "-3.9s" }} />
                    <circle cx="569" cy="421" r="2" fill="#FFF3A8" className="lp-jFly" style={{ animationDelay: "-1.0s" }} />
                    <circle cx="755" cy="382" r="2" fill="#FFF3A8" className="lp-jFly" style={{ animationDelay: "-1.4s" }} />
                    <circle cx="104" cy="384" r="2" fill="#FFF3A8" className="lp-jFly" style={{ animationDelay: "-1.8s" }} />
                    <circle cx="583" cy="433" r="2" fill="#FFF3A8" className="lp-jFly" style={{ animationDelay: "-3.1s" }} />
                    <circle cx="519" cy="383" r="2" fill="#FFF3A8" className="lp-jFly" style={{ animationDelay: "-0.9s" }} />
                    <circle cx="85" cy="434" r="2" fill="#FFF3A8" className="lp-jFly" style={{ animationDelay: "-3.2s" }} />
                    <circle cx="197" cy="448" r="2" fill="#FFF3A8" className="lp-jFly" style={{ animationDelay: "-1.3s" }} />
                    <circle cx="163" cy="440" r="2" fill="#FFF3A8" className="lp-jFly" style={{ animationDelay: "-0.6s" }} />
                    <circle cx="548" cy="446" r="2" fill="#FFF3A8" className="lp-jFly" style={{ animationDelay: "-3.4s" }} />
                    <circle cx="725" cy="436" r="2" fill="#FFF3A8" className="lp-jFly" style={{ animationDelay: "-3.8s" }} />
                    <circle cx="524" cy="454" r="2" fill="#FFF3A8" className="lp-jFly" style={{ animationDelay: "-3.8s" }} />
                    <circle cx="108" cy="408" r="2" fill="#FFF3A8" className="lp-jFly" style={{ animationDelay: "-1.8s" }} />
                    <circle cx="592" cy="417" r="2" fill="#FFF3A8" className="lp-jFly" style={{ animationDelay: "-3.3s" }} />
                    <circle cx="595" cy="401" r="2" fill="#FFF3A8" className="lp-jFly" style={{ animationDelay: "-2.1s" }} />
                  </g>
                </svg>
                {v.sc.is1 ? (
                  <div className="lp-jcards">
                    <div className="lp-jPop" style={{ position: "absolute", left: "22px", top: "22px", width: "250px", padding: "14px 16px", borderRadius: "20px", background: "rgba(11,34,41,.88)", backdropFilter: "blur(10px)", color: "#fff", boxShadow: "0 20px 40px rgba(0,0,0,.25)" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                        <span style={{ width: "38px", height: "38px", borderRadius: "50%", background: "linear-gradient(160deg,#FFE37A,#F5B533)", color: "#4A3300", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: "800", fontSize: "13px", flex: "none" }}>{"GT"}
                        </span>
                        <span style={{ flex: "1", minWidth: "0" }}>
                          <b style={{ fontSize: "14px", display: "block" }}>{"Calling Gloria T."}
                          </b>
                          <span style={{ fontSize: "12px", color: "#A9C4C4" }}>{"Owner · 418 Pine St"}
                          </span>
                        </span>
                        <span style={{ fontFamily: "var(--font-head), sans-serif", fontWeight: "800", fontSize: "13px", color: "#4FD1A1" }}>{"02:14"}
                        </span>
                      </div>
                      <div aria-hidden="true" style={{ display: "flex", alignItems: "center", gap: "3px", height: "26px", marginTop: "10px" }}>
                        <span className="lp-jBar" style={{ animationDelay: "0s" }} />
                        <span className="lp-jBar" style={{ animationDelay: "-.3s" }} />
                        <span className="lp-jBar" style={{ animationDelay: "-.6s" }} />
                        <span className="lp-jBar" style={{ animationDelay: "-.2s" }} />
                        <span className="lp-jBar" style={{ animationDelay: "-.8s" }} />
                        <span className="lp-jBar" style={{ animationDelay: "-.4s" }} />
                        <span className="lp-jBar" style={{ animationDelay: "-.1s" }} />
                        <span className="lp-jBar" style={{ animationDelay: "-.7s" }} />
                        <span className="lp-jBar" style={{ animationDelay: "-.5s" }} />
                        <span className="lp-jBar" style={{ animationDelay: "-.9s" }} />
                        <span className="lp-jBar" style={{ animationDelay: "-.35s" }} />
                        <span className="lp-jBar" style={{ animationDelay: "-.65s" }} />
                        <span className="lp-jBar" style={{ animationDelay: "-.15s" }} />
                        <span className="lp-jBar" style={{ animationDelay: "-.85s" }} />
                        <span className="lp-jBar" style={{ animationDelay: "-.45s" }} />
                        <span className="lp-jBar" style={{ animationDelay: "-.25s" }} />
                        <span className="lp-jBar" style={{ animationDelay: "-.75s" }} />
                        <span className="lp-jBar" style={{ animationDelay: "-.55s" }} />
                      </div>
                      <div style={{ fontSize: "12px", color: "#C9DADA", marginTop: "8px" }}>{"Script · answer 7 of 18: \"Will they damage my house?\""}
                      </div>
                    </div>
                    <div className="lp-jPop" style={{ position: "absolute", right: "22px", top: "22px", width: "220px", padding: "14px 16px", borderRadius: "20px", background: "rgba(255,255,255,.94)", boxShadow: "0 20px 40px rgba(20,37,46,.2)", animationDelay: ".15s" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                        <b style={{ fontSize: "13px" }}>{"Deal check"}
                        </b>
                        <span className="lp-sc" style={{ background: "#DDF1E8", color: "#0B5D43" }}>{"Works"}
                        </span>
                      </div>
                      <div style={{ display: "flex", justifyContent: "space-between", fontSize: "12.5px", color: "var(--muted)", marginTop: "8px" }}>
                        <span>{"6 rooms × $1,000"}
                        </span>
                        <b style={{ color: "var(--ink)" }}>{"$6,000"}
                        </b>
                      </div>
                      <div style={{ display: "flex", justifyContent: "space-between", fontSize: "12.5px", color: "var(--muted)", marginTop: "4px" }}>
                        <span>{"Rent, utilities, reserve"}
                        </span>
                        <b style={{ color: "var(--ink)" }}>{"−$2,050"}
                        </b>
                      </div>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginTop: "8px", paddingTop: "8px", borderTop: "1px solid #EEF1EF" }}>
                        <span style={{ fontSize: "12.5px", fontWeight: "700" }}>{"Profit"}
                        </span>
                        <b style={{ fontFamily: "var(--font-head), sans-serif", fontSize: "22px", color: "#0B8A5F" }}>{"$3,950/mo"}
                        </b>
                      </div>
                    </div>
                  </div>
                ) : null}
                {v.sc.is2 ? (
                  <div className="lp-jcards">
                    <div className="lp-jPop" style={{ position: "absolute", left: "22px", top: "22px", width: "260px", padding: "16px 18px", borderRadius: "6px 22px 22px 22px", background: "#FFFDF6", boxShadow: "0 24px 48px rgba(60,30,0,.25)", transform: "rotate(-2deg)", color: "var(--ink)" }}>
                      <div style={{ fontSize: "11px", fontWeight: "800", letterSpacing: ".12em", color: "#8A6A1E" }}>{"COMPANY LEASE"}
                      </div>
                      <b style={{ fontFamily: "var(--font-head), sans-serif", fontSize: "17px", display: "block", marginTop: "4px" }}>{"418 Pine St"}
                      </b>
                      <div style={{ fontSize: "12.5px", color: "var(--muted)", marginTop: "2px" }}>{"24 months · $1,500 a month · rooms may be rented"}
                      </div>
                      <svg viewBox="0 0 220 46" aria-hidden="true" style={{ display: "block", width: "100%", height: "46px", marginTop: "8px" }}>
                        <path className="lp-jSign" d="M6 34 C20 6 30 6 26 30 C24 40 40 14 48 22 C54 28 50 36 58 30 C70 20 74 12 80 26 C84 34 92 22 100 24 C110 26 112 34 124 26 C136 18 146 30 160 22 C170 16 182 26 214 18" fill="none" stroke="#1D3A8A" strokeWidth="2.4" strokeLinecap="round" />
                        <line x1="4" y1="42" x2="216" y2="42" stroke="#D8D2C6" strokeWidth="1" />
                      </svg>
                      <div style={{ display: "flex", justifyContent: "space-between", fontSize: "11px", color: "#8A979B" }}>
                        <span>{"Gloria T. · owner"}
                        </span>
                        <span>{"Signed Nov 26"}
                        </span>
                      </div>
                      <span className="lp-jStamp" style={{ position: "absolute", right: "14px", top: "14px", padding: "4px 10px", border: "2.5px solid #0B8A5F", borderRadius: "8px", color: "#0B8A5F", fontWeight: "800", fontSize: "12px", letterSpacing: ".1em", transform: "rotate(8deg)" }}>{"SIGNED"}
                      </span>
                    </div>
                    <div className="lp-jPop" style={{ position: "absolute", right: "22px", top: "22px", display: "flex", flexDirection: "column", gap: "8px", animationDelay: ".2s" }}>
                      <span style={{ display: "inline-flex", alignItems: "center", gap: "8px", padding: "10px 14px", borderRadius: "14px", background: "rgba(255,255,255,.94)", fontWeight: "700", fontSize: "13.5px", boxShadow: "0 14px 30px rgba(20,37,46,.18)" }}>
                        <span className="lp-ck" style={{ background: "#119A6C", color: "#fff", width: "18px", height: "18px", fontSize: "11px" }}>{"✓"}
                        </span>{"Room-rental permission"}
                      </span>
                      <span style={{ display: "inline-flex", alignItems: "center", gap: "8px", padding: "10px 14px", borderRadius: "14px", background: "rgba(255,255,255,.94)", fontWeight: "700", fontSize: "13.5px", boxShadow: "0 14px 30px rgba(20,37,46,.18)" }}>
                        <span className="lp-ck" style={{ background: "#119A6C", color: "#fff", width: "18px", height: "18px", fontSize: "11px" }}>{"✓"}
                        </span>{"City rules checked"}
                      </span>
                      <span style={{ display: "inline-flex", alignItems: "center", gap: "8px", padding: "10px 14px", borderRadius: "14px", background: "rgba(255,255,255,.94)", fontWeight: "700", fontSize: "13.5px", boxShadow: "0 14px 30px rgba(20,37,46,.18)" }}>
                        <span className="lp-ck" style={{ background: "#119A6C", color: "#fff", width: "18px", height: "18px", fontSize: "11px" }}>{"✓"}
                        </span>{"House record created"}
                      </span>
                    </div>
                  </div>
                ) : null}
                {v.sc.is3 ? (
                  <div className="lp-jcards">
                    <div className="lp-jPop" style={{ position: "absolute", left: "22px", top: "22px", width: "248px", padding: "14px 16px", borderRadius: "20px", background: "rgba(255,255,255,.95)", boxShadow: "0 20px 40px rgba(8,24,28,.3)", color: "var(--ink)" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                        <b style={{ fontSize: "13px" }}>{"Caseworker portal"}
                        </b>
                        <span className="lp-sc" style={{ background: "#DDF1E8", color: "#0B5D43" }}>{"6 matched"}
                        </span>
                      </div>
                      <div style={{ display: "flex", flexDirection: "column", gap: "7px", marginTop: "10px", fontSize: "12.5px" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                          <span style={{ width: "26px", height: "26px", borderRadius: "50%", background: "#E4E9FB", color: "#2B45A8", fontWeight: "800", fontSize: "10.5px", display: "flex", alignItems: "center", justifyContent: "center" }}>{"DH"}
                          </span>
                          <span style={{ flex: "1" }}>{"Derrick H. · VA Medical Ctr"}
                          </span>
                          <span className="lp-win lp-open" style={{ width: "12px" }} />
                        </div>
                        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                          <span style={{ width: "26px", height: "26px", borderRadius: "50%", background: "#FFF0A6", color: "#6C4A00", fontWeight: "800", fontSize: "10.5px", display: "flex", alignItems: "center", justifyContent: "center" }}>{"TR"}
                          </span>
                          <span style={{ flex: "1" }}>{"Tanya R. · your listing"}
                          </span>
                          <span className="lp-win lp-open" style={{ width: "12px" }} />
                        </div>
                        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                          <span style={{ width: "26px", height: "26px", borderRadius: "50%", background: "#DDF1E8", color: "#0B5D43", fontWeight: "800", fontSize: "10.5px", display: "flex", alignItems: "center", justifyContent: "center" }}>{"ML"}
                          </span>
                          <span style={{ flex: "1" }}>{"Marcus L. · Riverside Mission"}
                          </span>
                          <span className="lp-win lp-open" style={{ width: "12px" }} />
                        </div>
                      </div>
                      <div style={{ fontSize: "11.5px", color: "var(--muted)", marginTop: "8px" }}>{"+ 3 more · same written rules for everyone"}
                      </div>
                    </div>
                  </div>
                ) : null}
                {v.sc.is4 ? (
                  <div className="lp-jcards">
                    <div className="lp-jPop" style={{ position: "absolute", left: "22px", top: "22px", width: "230px", padding: "14px 16px", borderRadius: "20px", background: "rgba(255,255,255,.95)", boxShadow: "0 20px 40px rgba(8,24,28,.3)", color: "var(--ink)" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                        <b style={{ fontSize: "13px" }}>{"Move-in checklist"}
                        </b>
                        <span className="lp-sc" style={{ background: "#FFF0A6", color: "#6C4A00" }}>{"Dec 20"}
                        </span>
                      </div>
                      <div style={{ display: "flex", flexDirection: "column", gap: "6px", marginTop: "10px", fontSize: "12.5px", fontWeight: "600" }}>
                        <span className="lp-jTick" style={{ display: "flex", gap: "8px", alignItems: "center", animationDelay: ".2s" }}>
                          <span className="lp-ck" style={{ background: "#119A6C", color: "#fff", width: "18px", height: "18px", fontSize: "11px" }}>{"✓"}
                          </span>{"Utilities & Wi-Fi on"}
                        </span>
                        <span className="lp-jTick" style={{ display: "flex", gap: "8px", alignItems: "center", animationDelay: ".6s" }}>
                          <span className="lp-ck" style={{ background: "#119A6C", color: "#fff", width: "18px", height: "18px", fontSize: "11px" }}>{"✓"}
                          </span>{"Rooms furnished"}
                        </span>
                        <span className="lp-jTick" style={{ display: "flex", gap: "8px", alignItems: "center", animationDelay: "1s" }}>
                          <span className="lp-ck" style={{ background: "#119A6C", color: "#fff", width: "18px", height: "18px", fontSize: "11px" }}>{"✓"}
                          </span>{"House rules poster up"}
                        </span>
                        <span className="lp-jTick" style={{ display: "flex", gap: "8px", alignItems: "center", animationDelay: "1.4s" }}>
                          <span className="lp-ck" style={{ background: "#119A6C", color: "#fff", width: "18px", height: "18px", fontSize: "11px" }}>{"✓"}
                          </span>{"Agreements 6 of 6"}
                        </span>
                      </div>
                    </div>
                    <div className="lp-jPop" style={{ position: "absolute", right: "22px", top: "22px", width: "230px", padding: "12px 14px", borderRadius: "18px", background: "rgba(11,34,41,.88)", backdropFilter: "blur(10px)", color: "#fff", boxShadow: "0 20px 40px rgba(0,0,0,.25)", animationDelay: "1.6s" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "11px", color: "#A9C4C4" }}>
                        <span style={{ width: "18px", height: "18px", borderRadius: "5px", background: "linear-gradient(160deg,#1FB47F,#0B7A55)" }} />{"CoBunk member app · now"}
                      </div>
                      <b style={{ display: "block", fontSize: "14px", marginTop: "6px" }}>{"Welcome home, Derrick 🔑"}
                      </b>
                      <div style={{ fontSize: "12px", color: "#C9DADA", marginTop: "2px" }}>{"Room 2 · Wi-Fi: PineSt-Members · chores start Tue"}
                      </div>
                    </div>
                  </div>
                ) : null}
                {v.sc.is5 ? (
                  <div className="lp-jcards">
                    <div className="lp-jPop" style={{ position: "absolute", right: "22px", top: "22px", width: "250px", padding: "16px 18px", borderRadius: "22px", background: "linear-gradient(160deg, rgba(255,255,255,.97), rgba(255,248,222,.95))", boxShadow: "0 0 0 1px rgba(255,212,94,.5), 0 24px 50px rgba(0,0,0,.35)", color: "var(--ink)" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                        <b style={{ fontSize: "13px" }}>{"Pine St · December"}
                        </b>
                        <span className="lp-sc" style={{ background: "#DDF1E8", color: "#0B5D43" }}>{"6 of 6 paid"}
                        </span>
                      </div>
                      <div style={{ fontFamily: "var(--font-head), sans-serif", fontWeight: "800", fontSize: "34px", letterSpacing: "-0.03em", marginTop: "6px" }}>{"$6,000"}
                      </div>
                      <div style={{ fontSize: "12px", color: "var(--muted)" }}>{"Paid out to your Stripe account"}
                      </div>
                      <div aria-hidden="true" style={{ display: "flex", alignItems: "flex-end", gap: "5px", height: "44px", marginTop: "10px" }}>
                        <span className="lp-jGrow" style={{ height: "30%" }} />
                        <span className="lp-jGrow" style={{ height: "45%", animationDelay: ".1s" }} />
                        <span className="lp-jGrow" style={{ height: "55%", animationDelay: ".2s" }} />
                        <span className="lp-jGrow" style={{ height: "62%", animationDelay: ".3s" }} />
                        <span className="lp-jGrow" style={{ height: "80%", animationDelay: ".4s" }} />
                        <span className="lp-jGrow" style={{ height: "100%", animationDelay: ".5s", background: "linear-gradient(180deg,#FFE37A,#F5B533)" }} />
                      </div>
                      <div style={{ display: "flex", justifyContent: "space-between", marginTop: "10px", paddingTop: "10px", borderTop: "1px solid #EEE6CC", fontSize: "12.5px" }}>
                        <span style={{ fontWeight: "700" }}>{"Profit this house"}
                        </span>
                        <b style={{ color: "#0B8A5F" }}>{"$3,950"}
                        </b>
                      </div>
                    </div>
                  </div>
                ) : null}
              </div>
              <div className="lp-glass" style={{ position: "relative", margin: "-46px 24px 0", padding: "18px 20px", boxShadow: "0 24px 50px rgba(20,37,46,.18)" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
                  <b style={{ fontFamily: "var(--font-head), sans-serif", fontSize: "17px" }}>{"CoBunk · "}{v.cur.screen}
                  </b>
                  <span className="lp-sc" style={{ background: "var(--mint)", color: "#0B5D43" }}>{v.cur.tag}
                  </span>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(140px, 100%), 1fr))", gap: "10px", marginTop: "12px" }}>
                  {v.cur.kpis.map((k, k_i) => (
                    <Fragment key={k_i}>
                      <div className="lp-mini" style={{ padding: "10px 12px" }}>
                        <div style={{ fontSize: "12px", color: "var(--muted)" }}>{k.l}
                        </div>
                        <div style={{ fontFamily: "var(--font-head), sans-serif", fontWeight: "800", fontSize: "20px", marginTop: "2px" }}>{k.v}
                        </div>
                      </div>
                    </Fragment>
                  ))}
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: "6px", marginTop: "10px" }}>
                  {v.cur.rows.map((r, r_i) => (
                    <Fragment key={r_i}>
                      <div style={{ display: "flex", justifyContent: "space-between", gap: "10px", fontSize: "13.5px", padding: "6px 2px", borderBottom: "1px solid #F0F2F1" }}>
                        <span>{r.a}
                        </span>
                        <span className="lp-sc" style={{ background: r.bg, color: r.fg }}>{r.b}
                        </span>
                      </div>
                    </Fragment>
                  ))}
                </div>
              </div>
            </div>
            <div className="lp-jcard" style={{ flex: "1 1 360px", padding: "34px", borderRadius: "28px", border: "1.5px solid #EBCB64", background: "rgba(255,253,245,.9)", position: "relative", overflow: "hidden" }}>
              <span className="lp-wdeco" aria-hidden="true">
                <i className={lpc(v.d0)} />
                <i className={lpc(v.d1)} />
                <i className={lpc(v.d2)} />
                <i className={lpc(v.d3)} />
                <i className={lpc(v.d4)} />
                <i className={lpc(v.d5)} />
              </span>
              <div style={{ display: "flex", gap: "12px", alignItems: "center" }}>
                <span style={{ padding: "4px 9px", borderRadius: "8px", border: "1.5px solid #EBCB64", fontWeight: "800", fontSize: "13px", color: "var(--gold-ink)" }}>{"0"}{v.cur.n}
                </span>
                <span className="lp-eyebrow" style={{ color: "var(--gold-ink)" }}>{v.cur.eyebrow}
                </span>
              </div>
              <h3 className="lp-h lp-jtitle" style={{ fontSize: "36px", marginTop: "18px", letterSpacing: "-0.035em" }}>{v.cur.title}
              </h3>
              <p className="lp-lead" style={{ margin: "14px 0 0" }}>{v.cur.body}
              </p>
              <div style={{ display: "flex", alignItems: "center", gap: "10px", marginTop: "20px", fontSize: "14px", fontWeight: "700" }}>
                <span aria-hidden="true" style={{ display: "flex", gap: "4px" }}>
                  {v.sc.wins.map((w, w_i) => (
                    <Fragment key={w_i}>
                      <span className={lpc(`win ${w.c}`)} style={{ width: "14px" }} />
                    </Fragment>
                  ))}
                </span>{v.sc.count}
              </div>
              <div style={{ display: "flex", gap: "10px", flexWrap: "wrap", marginTop: "22px" }}>
                <button className="lp-obtn" type="button" onClick={v.prev} aria-label="Previous step" style={{ minHeight: "46px", padding: "0 18px" }}>{"←"}
                </button>
                <button className="lp-gbtn" type="button" onClick={v.next} style={{ minHeight: "46px" }}>{v.nextLabel}
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>
      <section className="lp-sec" id="who" style={{ padding: "110px 0", background: "radial-gradient(600px 400px at 0% 0%, #FFF6D6 0%, transparent 60%)" }}>
        <div className="lp-wrap">
          <div style={{ display: "flex", flexWrap: "wrap", gap: "40px", alignItems: "flex-end", justifyContent: "space-between" }}>
            <div style={{ flex: "1 1 560px" }}>
              <div className="lp-eyebrow">{"Built around the work you do"}
              </div>
              <h2 className="lp-h" style={{ fontSize: "clamp(40px, 4.6vw, 62px)", marginTop: "18px" }}>{"One workspace for the owner,"}
                <br />
                <span className="lp-acc">{"the house manager and the caseworker."}
                </span>
              </h2>
            </div>
            <p className="lp-lead" style={{ flex: "1 1 380px", margin: "0" }}>{"Whether you lease your first house or run a dozen, everyone sees what they need and nothing they don't. Caseworkers never see member payments. Members never see each other's details."}
            </p>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(300px, 100%), 1fr))", gap: "22px", marginTop: "48px" }}>
            {v.who.map((w, w_i) => (
              <Fragment key={w_i}>
                <div className="lp-card" style={{ padding: "32px 30px" }}>
                  <span className="lp-wdeco" aria-hidden="true">
                    <i className="lp-l" />
                    <i className="lp-l" />
                    <i />
                    <i className="lp-l" />
                    <i />
                    <i className="lp-l" />
                  </span>
                  <div style={{ fontSize: "12px", fontWeight: "800", letterSpacing: ".14em", color: "var(--gold-ink)" }}>{w.k}
                  </div>
                  <span className="lp-gicon" aria-hidden="true" style={{ marginTop: "26px" }}>
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#14252E" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d={w.icon} />
                    </svg>
                  </span>
                  <h3 className="lp-h" style={{ fontSize: "23px", marginTop: "22px", letterSpacing: "-0.03em" }}>{w.t}
                  </h3>
                  <p style={{ color: "var(--muted)", lineHeight: "1.65", margin: "12px 0 0" }}>{w.d}
                  </p>
                  <a href="#tools" className="lp-wlink" style={{ display: "inline-block", marginTop: "20px", fontWeight: "700", color: "var(--ink)", textUnderlineOffset: "4px" }}>{w.l}{" ↗"}
                  </a>
                </div>
              </Fragment>
            ))}
          </div>
        </div>
      </section>
      <section className="lp-sec" id="tools" style={{ padding: "110px 0", background: "linear-gradient(180deg,#FFF8E2 0%, #F3F6F5 30%)" }}>
        <div className="lp-wrap">
          <div style={{ display: "flex", flexWrap: "wrap", gap: "40px", alignItems: "flex-end", justifyContent: "space-between" }}>
            <div style={{ flex: "1 1 520px" }}>
              <div className="lp-eyebrow">{"Everything in one workspace"}
              </div>
              <h2 className="lp-h" style={{ fontSize: "clamp(44px, 5vw, 72px)", marginTop: "18px" }}>{"Six tools."}
                <br />
                <span className="lp-acc">{"One more light on."}
                </span>
              </h2>
            </div>
            <p className="lp-lead" style={{ flex: "1 1 420px", margin: "0" }}>{"Each tool moves a house one step closer to full: hunt, offer, fill, match, collect and protect. They're 6 of the 30 tools that share one login."}
            </p>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(420px, 100%), 1fr))", gap: "24px", marginTop: "52px" }}>
            {v.tools.map((t, t_i) => (
              <Fragment key={t_i}>
                <div className="lp-card" style={{ padding: "30px 30px 26px", display: "flex", flexDirection: "column", gap: "14px" }}>
                  <span className="lp-wdeco" aria-hidden="true">
                    {t.lit.map((l, l_i) => (
                      <Fragment key={l_i}>
                        <i className={lpc(l)} />
                      </Fragment>
                    ))}
                  </span>
                  <span className="lp-chip" style={{ alignSelf: "flex-start" }}>
                    <span style={{ width: "7px", height: "7px", borderRadius: "50%", background: "#D4A72C" }} />{t.k}
                  </span>
                  <h3 className="lp-h" style={{ fontSize: "32px", letterSpacing: "-0.035em" }}>{t.t}
                  </h3>
                  <p style={{ color: "var(--muted)", lineHeight: "1.65", margin: "0", fontSize: "16px" }}>{t.d}
                  </p>
                  <div style={{ borderRadius: "20px", background: "linear-gradient(180deg, #0E2830, #1B4146)", padding: "16px", display: "flex", flexDirection: "column", gap: "8px", boxShadow: "inset 0 1px 0 rgba(255,255,255,.08)" }}>
                    {t.rows.map((r, r_i) => (
                      <Fragment key={r_i}>
                        <div style={{ display: "flex", justifyContent: "space-between", gap: "10px", alignItems: "center", fontSize: "13.5px", padding: "10px 12px", borderRadius: "12px", background: "rgba(255,255,255,.94)" }}>
                          <span style={{ fontWeight: "600" }}>{r.a}
                          </span>
                          <span className="lp-sc" style={{ background: r.bg, color: r.fg }}>{r.b}
                          </span>
                        </div>
                      </Fragment>
                    ))}
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px", flexWrap: "wrap", marginTop: "4px" }}>
                    <span style={{ fontSize: "13px", color: "#7A888C" }}>{"Sample data · real CoBunk screen"}
                    </span>
                    <a className="lp-gbtn" href="#pricing" style={{ minHeight: "42px", fontSize: "14px" }}>{"Explore this tool ↗"}
                    </a>
                  </div>
                </div>
              </Fragment>
            ))}
          </div>
        </div>
      </section>
      <section className="lp-sec" style={{ padding: "110px 0 140px", position: "relative", overflow: "hidden", color: "#fff", background: "radial-gradient(700px 400px at 85% 10%, rgba(79,209,161,.14), transparent 60%), linear-gradient(180deg, #0B2229 0%, #123139 60%, #1B4146 100%)" }}>
        <div className="lp-wrap" style={{ position: "relative" }}>
          <span style={{ display: "inline-flex", alignItems: "center", gap: "10px", fontSize: "12px", fontWeight: "800", letterSpacing: ".14em", color: "#FFE7A3" }}>
            <span className="lp-win lp-lit" aria-hidden="true" style={{ width: "14px" }} />{"ILLUSTRATIVE OPERATOR STORIES"}
          </span>
          <h2 className="lp-h" style={{ fontSize: "clamp(44px, 5vw, 72px)", marginTop: "22px", color: "#fff" }}>{"Fewer dark windows."}
            <br />
            <span className="lp-gl">{"More houses that run themselves."}
            </span>
          </h2>
          <p style={{ margin: "22px 0 0", maxWidth: "680px", fontSize: "17px", lineHeight: "1.7", color: "#C9DADA" }}>{"These sample stories show the kind of week CoBunk is designed to give you. They're not real reviews."}
          </p>
          <div style={{ position: "relative", display: "flex", flexWrap: "wrap", gap: "22px", justifyContent: "center", alignItems: "flex-start", marginTop: "60px", color: "var(--ink)" }}>
            <div className="lp-stars lp-stars-posts" aria-hidden="true">
              {v.stars3.map((st, st_i) => (
                <span key={st_i} className="lp-star" style={{ left: st.x, top: st.y, width: "2px", height: "2px", animation: `lp-cbTwinkle ${st.t} ease-in-out ${st.d} infinite` }} />
              ))}
            </div>
            {v.posts.map((p, p_i) => (
              <Fragment key={p_i}>
                <div className="lp-post" style={{ flex: "0 1 360px", transform: `rotate(${p.r}) translateY(${p.y})` }}>
                  <div style={{ display: "flex", gap: "12px", alignItems: "center" }}>
                    <span style={{ width: "46px", height: "46px", borderRadius: "50%", background: p.bg, display: "flex", alignItems: "center", justifyContent: "center", fontWeight: "800", color: p.fg }}>{p.i}
                    </span>
                    <div style={{ flex: "1" }}>
                      <b>{p.n}
                      </b>{" "}
                      <svg className="lp-rstar" width="15" height="15" viewBox="0 0 24 24" aria-hidden="true"><path fill="#D4A72C" d="M12 2.6l2.9 6 6.5.8-4.8 4.5 1.2 6.5L12 17.3l-5.8 3.1 1.2-6.5-4.8-4.5 6.5-.8z" /></svg>{" "}
                      <span style={{ color: "var(--muted)", fontSize: "14px" }}>{"sample story"}
                      </span>
                      <div style={{ color: "var(--acc)", fontWeight: "700" }}>{p.h}
                      </div>
                    </div>
                    <span aria-hidden="true" style={{ display: "flex", gap: "3px" }}>
                      <span className="lp-win lp-lit" style={{ width: "10px" }} />
                      <span className="lp-win lp-lit" style={{ width: "10px" }} />
                      <span className="lp-win lp-lit" style={{ width: "10px" }} />
                    </span>
                  </div>
                  <p style={{ fontSize: "16.5px", lineHeight: "1.6", margin: "16px 0 0" }}>{p.q}
                  </p>
                  <div style={{ display: "flex", justifyContent: "space-between", borderTop: "1px solid #EEF0EF", marginTop: "16px", paddingTop: "12px", color: "var(--muted)", fontSize: "13.5px", fontWeight: "600" }}>
                    <span>{p.stat}
                    </span>
                    <span style={{ color: "#0B5D43" }}>{p.stat2}
                    </span>
                  </div>
                </div>
              </Fragment>
            ))}
          </div>
        </div>
      </section>
      <section className="lp-sec" id="pricing" style={{ padding: "110px 0", background: "var(--cream)" }}>
        <div className="lp-wrap">
          <div style={{ textAlign: "center" }}>
            <div className="lp-eyebrow">{"Priced by the bed"}
            </div>
            <h2 className="lp-h" style={{ fontSize: "clamp(40px, 4.6vw, 62px)", marginTop: "18px" }}>{"Start with one house. "}
              <span className="lp-acc">{"Light up a whole street."}
              </span>
            </h2>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(300px, 100%), 1fr))", gap: "22px", marginTop: "52px", alignItems: "stretch" }}>
            {v.plans.map((p, p_i) => (
              <Fragment key={p_i}>
                <div className="lp-card lp-plan" style={{ padding: "34px 30px", display: "flex", flexDirection: "column", gap: "16px", border: p.bd, background: p.bg }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <b className="lp-h" style={{ fontSize: "22px", letterSpacing: "-0.02em" }}>{p.n}
                    </b>
                    {p.pop ? (
                      <>
                        <span className="lp-chip">{"Most popular"}
                        </span>
                      </>
                    ) : null}
                  </div>
                  <div>
                    <span className="lp-h" style={{ fontSize: "46px" }}>{p.price}
                    </span>
                    <span style={{ color: "var(--muted)" }}>{" / month"}
                    </span>
                  </div>
                  <div aria-label={p.beds} style={{ borderRadius: "16px", padding: "14px", background: "linear-gradient(180deg, #0E2830, #1B4146)" }}>
                    <div aria-hidden="true" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, 12px)", gap: "5px" }}>
                      {p.wins.map((w, w_i) => (
                        <Fragment key={w_i}>
                          <span className={lpc(`win ${w.c}`)} style={{ width: "12px", animationDelay: w.d }} />
                        </Fragment>
                      ))}
                    </div>
                    <div style={{ color: "#E7EFEE", fontWeight: "700", fontSize: "14px", marginTop: "10px" }}>{p.beds}
                    </div>
                  </div>
                  <ul style={{ listStyle: "none", padding: "0", margin: "0", display: "flex", flexDirection: "column", gap: "10px" }}>
                    {p.f.map((f, f_i) => (
                      <Fragment key={f_i}>
                        <li style={{ display: "flex", gap: "10px" }}>
                          <span className="lp-ck" style={{ background: "#119A6C", color: "#fff" }}>{"✓"}
                          </span>{f}
                        </li>
                      </Fragment>
                    ))}
                  </ul>
                  <a className={lpc(p.btn)} href="/today" style={{ marginTop: "auto", justifyContent: "center" }}>{p.cta}
                  </a>
                </div>
              </Fragment>
            ))}
          </div>
        </div>
      </section>
      <section className="lp-sec" id="faq" style={{ padding: "110px 0" }}>
        <div className="lp-wrap" style={{ display: "flex", flexWrap: "wrap", gap: "60px" }}>
          <div style={{ flex: "1 1 340px" }}>
            <div className="lp-eyebrow">{"Questions"}
            </div>
            <h2 className="lp-h" style={{ fontSize: "clamp(38px, 4vw, 54px)", marginTop: "18px" }}>{"Good to know "}
              <span className="lp-acc">{"before you start."}
              </span>
            </h2>
          </div>
          <div style={{ flex: "2 1 560px" }}>
            <details className="lp-faq" open>
              <summary>{"Does CoBunk hold my money?"}
              </summary>
              <p className="lp-lead" style={{ margin: "12px 0 0" }}>{"No. Members and agencies pay into your own Stripe account. CoBunk never touches the money."}
              </p>
            </details>
            <details className="lp-faq">
              <summary>{"Do I need my landlord's permission to rent by the room?"}
              </summary>
              <p className="lp-lead" style={{ margin: "12px 0 0" }}>{"Yes. CoBunk won't let you mark a house ready until the room-rental permission is signed, the city rules are checked and insurance is in place."}
              </p>
            </details>
            <details className="lp-faq">
              <summary>{"Can caseworkers send referrals straight in?"}
              </summary>
              <p className="lp-lead" style={{ margin: "12px 0 0" }}>{"Yes. Each agency gets a portal with your open beds and a referral form. You decide who moves in, using the same rules for everyone."}
              </p>
            </details>
            <details className="lp-faq">
              <summary>{"Do I get house rules and a poster?"}
              </summary>
              <p className="lp-lead" style={{ margin: "12px 0 0" }}>{"Yes. Write your rules once and CoBunk puts them in the member agreement, the member app and a print-ready poster for every house."}
              </p>
            </details>
            <details className="lp-faq">
              <summary>{"Does it work with PadSplit?"}
              </summary>
              <p className="lp-lead" style={{ margin: "12px 0 0" }}>{"You can import your PadSplit rooms and payouts from a CSV so every house sits in one report."}
              </p>
            </details>
            <details className="lp-faq">
              <summary>{"Is my data private from other operators?"}
              </summary>
              <p className="lp-lead" style={{ margin: "12px 0 0" }}>{"Yes. Every company has its own locked workspace, and only the people you invite can see it."}
              </p>
            </details>
          </div>
        </div>
      </section>
      <section style={{ padding: "0 0 100px" }}>
        <div className="lp-wrap">
          <div className="lp-cta" style={{ position: "relative", overflow: "hidden", borderRadius: "36px", padding: "70px 56px 0", color: "#fff", background: "radial-gradient(500px 260px at 88% 0%, rgba(79,209,161,.3), transparent 60%), linear-gradient(180deg, #0B2229 0%, #1B4146 70%, #3E6A63 100%)" }}>
            <div style={{ position: "relative", display: "flex", flexWrap: "wrap", gap: "30px", alignItems: "center", justifyContent: "space-between" }}>
              <div style={{ flex: "1 1 520px" }}>
                <h2 className="lp-h" style={{ fontSize: "clamp(38px, 4.4vw, 58px)", color: "#fff" }}>{"Your next house is out there."}
                  <br />
                  <span className="lp-gl">{"Let's turn the lights on."}
                  </span>
                </h2>
                <p style={{ color: "#C5D0D3", fontSize: "17px", lineHeight: "1.6", margin: "18px 0 0" }}>{"Start free, bring your first house, and invite your house manager."}
                </p>
              </div>
              <a className="lp-gbtn" href="#pricing" style={{ minHeight: "58px", fontSize: "17px", padding: "0 30px" }}>{"Start free trial ↗"}
              </a>
            </div>
            <div aria-hidden="true" className="lp-cta-street" style={{ position: "relative", display: "flex", justifyContent: "center", alignItems: "flex-end", gap: "22px", marginTop: "50px" }}>
              <div className="lp-stars lp-stars-cta">
                {v.stars4.map((st, st_i) => (
                  <span key={st_i} className="lp-star" style={{ left: st.x, top: st.y, width: "2px", height: "2px", animation: `lp-cbTwinkle ${st.t} ease-in-out ${st.d} infinite` }} />
                ))}
              </div>
              <div className="lp-hs" style={{ "--w": "110px" } as CSSProperties}>
                <div className="lp-roof" style={{ background: "#183A3D" }} />
                <div className="lp-wall" style={{ background: "#2E5A5A" }}>
                  <div className="lp-wins" style={{ gridTemplateColumns: "repeat(3, 1fr)" }}>
                    <span className="lp-win lp-lit" />
                    <span className="lp-win lp-lit" />
                    <span className="lp-win lp-lit" />
                    <span className="lp-win lp-lit" />
                    <span className="lp-win lp-lit" />
                    <span className="lp-win lp-lit" />
                  </div>
                  <span className="lp-door" />
                </div>
              </div>
              <div className="lp-hs" style={{ "--w": "84px" } as CSSProperties}>
                <div className="lp-roof" style={{ background: "#22313F" }} />
                <div className="lp-wall" style={{ background: "#3A4F63" }}>
                  <div className="lp-wins" style={{ gridTemplateColumns: "repeat(2, 1fr)" }}>
                    <span className="lp-win lp-lit" />
                    <span className="lp-win lp-lit" />
                    <span className="lp-win lp-lit" />
                    <span className="lp-win lp-lit" />
                  </div>
                  <span className="lp-door" />
                </div>
              </div>
              <div className="lp-hs" style={{ "--w": "136px" } as CSSProperties}>
                <div className="lp-roof" style={{ background: "#24292D" }} />
                <div className="lp-wall" style={{ background: "#3A3F44" }}>
                  <div className="lp-wins" style={{ gridTemplateColumns: "repeat(3, 1fr)" }}>
                    <span className="lp-win lp-flick" />
                    <span className="lp-win" />
                    <span className="lp-win" />
                    <span className="lp-win" />
                    <span className="lp-win" />
                    <span className="lp-win" />
                  </div>
                  <span className="lp-door" />
                </div>
              </div>
              <div className="lp-hs" style={{ "--w": "96px" } as CSSProperties}>
                <div className="lp-roof" style={{ background: "#33281D" }} />
                <div className="lp-wall" style={{ background: "#5B4B3A" }}>
                  <div className="lp-wins" style={{ gridTemplateColumns: "repeat(2, 1fr)" }}>
                    <span className="lp-win lp-lit" />
                    <span className="lp-win lp-lit" />
                    <span className="lp-win lp-lit" />
                    <span className="lp-win lp-lit" />
                  </div>
                  <span className="lp-door" />
                </div>
              </div>
            </div>
            <div aria-hidden="true" style={{ height: "26px", margin: "0 -56px", background: "#0E1D20" }} />
          </div>
        </div>
      </section>
      <footer className="lp-foot" style={{ borderTop: "1px solid var(--line)", padding: "28px 0", fontSize: "14px", color: "var(--muted)" }}>
        <div className="lp-wrap" style={{ display: "flex", justifyContent: "space-between", gap: "16px", flexWrap: "wrap" }}>
          <span>{"© 2026 CoBunk · cobunk.com"}
          </span>
          <span style={{ display: "flex", gap: "20px" }}>
            <a href="/signin" style={{ color: "var(--muted)" }}>{"Sign in"}
            </a>
          </span>
        </div>
      </footer>
    </div>
  );
}
