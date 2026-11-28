"use client";

import { useEffect, useRef } from "react";

/** A dialog over the page. Escape or the backdrop closes it. */
export function Modal({ title, onClose, children, wide = false, footer }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean; footer?: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    box.current?.querySelector<HTMLElement>("input, select, textarea, button")?.focus();
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", key);
    return () => { window.removeEventListener("keydown", key); prev?.focus?.(); };
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-[rgba(11,34,41,0.45)] p-3 sm:p-6 print:static print:bg-transparent print:p-0" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={box} role="dialog" aria-modal="true" aria-label={title} className={`card my-4 flex w-full flex-col gap-4 ${wide ? "max-w-[1100px]" : "max-w-[620px]"} print:my-0 print:max-w-none print:border-0 print:shadow-none`}>
        <div className="flex items-start gap-3 print:hidden">
          <h2 className="mr-auto text-[20px]">{title}</h2>
          <button className="btn sm ghost" onClick={onClose} aria-label="Close">✕</button>
        </div>
        {children}
        {footer ? <div className="flex flex-wrap justify-end gap-2 border-t border-[var(--line)] pt-3 print:hidden">{footer}</div> : null}
      </div>
    </div>
  );
}

/** "Are you sure?" inside the app, never the browser's pop-up. */
export function Confirm({ title, children, yes, danger = false, onYes, onNo }: { title: string; children: React.ReactNode; yes: string; danger?: boolean; onYes: () => void; onNo: () => void }) {
  return (
    <Modal title={title} onClose={onNo} footer={<><button className="btn" onClick={onNo}>Cancel</button><button className={`btn ${danger ? "danger" : "pri"}`} onClick={onYes}>{yes}</button></>}>
      <div className="text-[14.5px]">{children}</div>
    </Modal>
  );
}
