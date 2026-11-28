"use client";

// Drawing a signature with a finger, pen or mouse, on a plain canvas. Saved as a PNG data URL.

import { useEffect, useRef, useState } from "react";
import { initialsOf } from "@/lib/esign";
import { Modal } from "./Modal";

function Pad({ onChange, height = 160 }: { onChange: (dataUrl: string | null) => void; height?: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const drawn = useRef(false);
  const last = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const c = canvas.current!;
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    c.width = c.clientWidth * ratio;
    c.height = height * ratio;
    const ctx = c.getContext("2d")!;
    ctx.scale(ratio, ratio);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.lineWidth = 2.4;
    ctx.strokeStyle = "#14252e";
  }, [height]);

  const at = (e: React.PointerEvent) => {
    const r = canvas.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const clear = () => {
    const c = canvas.current!;
    c.getContext("2d")!.clearRect(0, 0, c.width, c.height);
    drawn.current = false;
    onChange(null);
  };

  return (
    <div className="flex flex-col gap-1.5">
      <canvas
        ref={canvas}
        aria-label="Draw your signature here"
        className="w-full touch-none rounded-[12px] border border-[#d3dcd8] bg-[repeating-linear-gradient(transparent,transparent_calc(100%-36px),#cfd8d4_calc(100%-36px),#cfd8d4_calc(100%-35px),transparent_calc(100%-35px))] bg-white"
        style={{ height }}
        onPointerDown={(e) => { (e.target as HTMLElement).setPointerCapture(e.pointerId); drawing.current = true; last.current = at(e); }}
        onPointerMove={(e) => {
          if (!drawing.current || !last.current) return;
          const p = at(e);
          const ctx = canvas.current!.getContext("2d")!;
          ctx.beginPath();
          ctx.moveTo(last.current.x, last.current.y);
          ctx.lineTo(p.x, p.y);
          ctx.stroke();
          last.current = p;
          drawn.current = true;
        }}
        onPointerUp={() => {
          drawing.current = false;
          last.current = null;
          if (drawn.current) onChange(canvas.current!.toDataURL("image/png"));
        }}
      />
      <button type="button" className="btn sm ghost self-start" onClick={clear}>Clear</button>
    </div>
  );
}

export type Adopted = { method: "typed" | "drawn"; name: string; initials: string; signature?: string };

/** Choose a signature once; it fills every signature (and initials) field of this signer's. */
export function SignatureDialog({ allow, initial, onAdopt, onClose }: { allow: ("typed" | "drawn")[]; initial: Adopted; onAdopt: (a: Adopted) => void; onClose: () => void }) {
  const [method, setMethod] = useState<"typed" | "drawn">(allow.includes(initial.method) ? initial.method : allow[0]);
  const [name, setName] = useState(initial.name);
  const [initials, setInitials] = useState(initial.initials || initialsOf(initial.name));
  const [drawing, setDrawing] = useState<string | null>(initial.signature ?? null);
  const ok = name.trim().length >= 2 && (method === "typed" || !!drawing);
  return (
    <Modal
      title="Adopt your signature"
      onClose={onClose}
      footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn pri" disabled={!ok} onClick={() => onAdopt({ method, name: name.trim(), initials: initials.trim() || initialsOf(name), signature: method === "drawn" ? drawing ?? undefined : undefined })}>Adopt and sign</button></>}
    >
      {allow.length > 1 ? (
        <div className="flex gap-1.5" role="group" aria-label="How to sign">
          <button className={`btn sm ${method === "typed" ? "pri" : ""}`} aria-pressed={method === "typed"} onClick={() => setMethod("typed")}>Type it</button>
          <button className={`btn sm ${method === "drawn" ? "pri" : ""}`} aria-pressed={method === "drawn"} onClick={() => setMethod("drawn")}>Draw it</button>
        </div>
      ) : null}
      <div className="grid gap-3 sm:grid-cols-[1fr_120px]">
        <label className="field">Your full name<input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={100} autoComplete="name" /></label>
        <label className="field">Initials<input className="input" value={initials} onChange={(e) => setInitials(e.target.value.slice(0, 6))} maxLength={6} /></label>
      </div>
      {method === "typed" ? (
        <div className="rounded-[12px] border border-[#d3dcd8] bg-white px-4 py-3">
          <span className="muted text-[12px]">Preview</span>
          <p className="font-[cursive] text-[30px] leading-tight">{name || "Your name"}</p>
        </div>
      ) : <Pad onChange={setDrawing} />}
      <p className="faint text-[12.5px]">By adopting it, you agree this is your electronic signature and initials, and that they count the same as signing on paper.</p>
    </Modal>
  );
}
