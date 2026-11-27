"use client";

// Upload buttons and lists of uploaded files and photos, for the team's pages.
// The member app uses StoredImage and PhotoPicker on their own.

import { useEffect, useRef, useState } from "react";
import { useStore } from "@/lib/store";
import { useAccount } from "@/lib/cloud/auth";
import { uid } from "@/lib/ops";
import { ACCEPT_FILES, ACCEPT_PHOTOS, ACCESS, attachFile, canOpen, detachFile, fileSize, filesFor, isImage, storagePath, uploadProblem, type Target } from "@/lib/attach";
import { deleteFile, fileError, fileUrl, saveFile, shrinkImage, type FileMode } from "@/lib/files";
import type { FileAccess, FileRecord } from "@/lib/types";

/** A stored photo, loaded through the storage rules. */
export function StoredImage({ mode, path, alt, size = 72 }: { mode: FileMode; path: string; alt: string; size?: number }) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    fileUrl(mode, path).then((u) => { if (live) setUrl(u); }, () => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [mode, path]);
  const box = { width: size, height: size };
  if (failed) return <span className="thumb faint" style={box} title="Couldn't open this photo">Photo</span>;
  if (!url) return <span className="thumb" style={box} aria-label="Loading photo" />;
  return (
    <a className="thumb" style={box} href={url} target="_blank" rel="noreferrer" title={alt}>
      {/* eslint-disable-next-line @next/next/no-img-element -- a blob: link from storage, not a page asset */}
      <img src={url} alt={alt} />
    </a>
  );
}

/** Opens a stored file (a PDF) in a new tab. */
function OpenFile({ mode, f }: { mode: FileMode; f: FileRecord }) {
  const [error, setError] = useState<string | null>(null);
  const open = async () => {
    // Open the tab right away so the browser doesn't block it, then point it at the file.
    const w = window.open("", "_blank");
    try {
      const url = await fileUrl(mode, f.path!);
      if (w) w.location.href = url;
      else window.location.href = url;
    } catch (e) {
      w?.close();
      setError(fileError(e));
    }
  };
  return (
    <>
      <button className="underline text-left" onClick={open}>{f.name}</button>
      {error ? <span role="alert" className="text-[12px] text-[#b42318]">{error}</span> : null}
    </>
  );
}

type UploadOpts = { target: Target; access: FileAccess; kind: string; photosOnly?: boolean };

/** Uploads files and adds them to the company's records. Returns the problems, if any. */
export function useUpload() {
  const { state, act, mode } = useStore();
  const orgId = state.org.id;
  return async (list: File[], o: UploadOpts, onProgress?: (done: number) => void) => {
    const problems: string[] = [];
    let done = 0;
    for (const raw of list) {
      try {
        const typeProblem = uploadProblem({ name: raw.name, type: raw.type, size: 1 }, o.photosOnly);
        if (typeProblem) throw new Error(typeProblem);
        const f = await shrinkImage(raw);
        const problem = uploadProblem(f, o.photosOnly);
        if (problem) throw new Error(problem);
        const id = uid("file");
        const path = storagePath(orgId, o.access, id, f.name);
        await saveFile(mode, path, f);
        act((s, now) => attachFile(s, { ...o.target, id, name: raw.name, kind: o.kind, path, type: f.type, size: f.size, access: o.access }, now));
      } catch (e) {
        problems.push(fileError(e));
      }
      onProgress?.(++done);
    }
    return problems;
  };
}

/** A button that uploads photos or PDFs to a record. */
export function UploadButton({ target, access = "team", kind = "Photos", photosOnly = false, label, multiple = true, small = true, onDone }: {
  target: Target;
  access?: FileAccess;
  kind?: string;
  photosOnly?: boolean;
  label?: string;
  multiple?: boolean;
  small?: boolean;
  onDone?: (added: number) => void;
}) {
  const upload = useUpload();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<{ done: number; of: number } | null>(null);
  const [problems, setProblems] = useState<string[]>([]);

  const pick = async (files: FileList | null) => {
    const list = Array.from(files ?? []);
    if (input.current) input.current.value = "";
    if (!list.length) return;
    setProblems([]);
    setBusy({ done: 0, of: list.length });
    const p = await upload(list, { target, access, kind, photosOnly }, (done) => setBusy({ done, of: list.length }));
    setBusy(null);
    setProblems(p);
    onDone?.(list.length - p.length);
  };

  const text = label ?? (photosOnly ? "Add photos" : "Upload");
  return (
    <span className="inline-flex flex-col gap-1">
      <label className={`btn ${small ? "sm" : ""} ${busy ? "opacity-70" : ""} cursor-pointer`} aria-disabled={!!busy}>
        <input
          ref={input}
          type="file"
          className="sr-only"
          accept={photosOnly ? ACCEPT_PHOTOS : ACCEPT_FILES}
          multiple={multiple}
          disabled={!!busy}
          onChange={(e) => pick(e.target.files)}
        />
        {busy ? (busy.of > 1 ? `Uploading ${Math.min(busy.done + 1, busy.of)} of ${busy.of}…` : "Uploading…") : text}
      </label>
      {problems.length ? (
        <span role="alert" className="text-[12.5px] font-semibold text-[#b42318]">{problems.join(" ")}</span>
      ) : null}
    </span>
  );
}

/** The files and photos attached to a record: photos as thumbnails, PDFs as links. */
export function AttachedFiles({ target, files: given, removable = true, empty }: { target?: Target; files?: FileRecord[]; removable?: boolean; empty?: React.ReactNode }) {
  const { state, act, mode } = useStore();
  const role = useAccount()?.role;
  const files = (given ?? (target ? filesFor(state, target) : [])).filter((f) => f.path);
  const [error, setError] = useState<string | null>(null);
  if (!files.length) return empty ? <>{empty}</> : null;

  const remove = async (f: FileRecord) => {
    if (!confirm(`Delete "${f.name}"? It can't be brought back.`)) return;
    setError(null);
    try {
      await deleteFile(mode, f.path!);
      act((s) => detachFile(s, f.id));
    } catch (e) {
      setError(fileError(e));
    }
  };

  const photos = files.filter((f) => isImage(f.type));
  const docs = files.filter((f) => !isImage(f.type));
  return (
    <div className="flex flex-col gap-2">
      {photos.length ? (
        <ul className="flex flex-wrap gap-2" aria-label="Photos">
          {photos.map((f) => (
            <li key={f.id} className="relative">
              {canOpen(f.access, role) ? <StoredImage mode={mode} path={f.path!} alt={f.name} /> : <Locked f={f} />}
              {removable && f.kind !== "Signed" && canOpen(f.access, role) ? (
                <button className="thumb-x" aria-label={`Delete ${f.name}`} onClick={() => remove(f)}>×</button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      {docs.length ? (
        <ul className="flex flex-col gap-1 text-[13.5px]">
          {docs.map((f) => (
            <li key={f.id} className="flex flex-wrap items-center gap-2">
              <span className="chip">PDF</span>
              {canOpen(f.access, role) ? <OpenFile mode={mode} f={f} /> : <span>{f.name} <span className="faint">({ACCESS[f.access!].label.toLowerCase()})</span></span>}
              <span className="faint text-[12px]">{f.size ? fileSize(f.size) : ""}</span>
              {removable && f.kind !== "Signed" && canOpen(f.access, role) ? (
                <button className="btn sm ghost !min-h-[26px] !px-2" aria-label={`Delete ${f.name}`} onClick={() => remove(f)}>×</button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      {error ? <p role="alert" className="text-[12.5px] font-semibold text-[#b42318]">{error}</p> : null}
    </div>
  );
}

/** One upload row per check: the papers or photos that prove each one. Uploading ticks the check. */
export function ProofList({ title, rows, target, access = "team", photosOnly = false, kind = "Photos", note, onSaved }: {
  title: string;
  rows: readonly (readonly [string, string])[];
  target: (check: string) => Target;
  access?: FileAccess;
  photosOnly?: boolean;
  kind?: string;
  note?: React.ReactNode;
  onSaved?: (label: string) => void;
}) {
  return (
    <div className="flex flex-col gap-3 rounded-[14px] bg-[#f4f8f6] p-4">
      <h4 className="text-[14px]">{title}</h4>
      {rows.map(([k, label]) => (
        <div key={k} className="flex flex-wrap items-center gap-3 border-b border-[#e4ebe8] pb-3 last:border-0 last:pb-0">
          <b className="w-[150px] text-[13.5px]">{label}</b>
          <AttachedFiles target={target(k)} />
          <UploadButton target={target(k)} access={access} kind={kind} photosOnly={photosOnly} label={photosOnly ? "Add a photo" : "Upload"} onDone={(n) => { if (n) onSaved?.(label); }} />
        </div>
      ))}
      {note ? <p className="faint text-[12.5px]">{note}</p> : null}
    </div>
  );
}

function Locked({ f }: { f: FileRecord }) {
  return <span className="thumb faint" style={{ width: 72, height: 72 }} title={ACCESS[f.access!].who}>Locked</span>;
}

/** Choose up to `max` photos before sending a form (the member app's repair request). */
export function PhotoPicker({ files, onChange, max = 3 }: { files: File[]; onChange: (f: File[]) => void; max?: number }) {
  const [previews, setPreviews] = useState<string[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => {
    const urls = files.map((f) => URL.createObjectURL(f));
    // eslint-disable-next-line react-hooks/set-state-in-effect -- previews follow the chosen files
    setPreviews(urls);
    return () => urls.forEach((u) => URL.revokeObjectURL(u));
  }, [files]);

  const add = (list: FileList | null) => {
    const picked = Array.from(list ?? []);
    const bad = picked.find((f) => uploadProblem({ name: f.name, type: f.type, size: 1 }, true));
    setProblem(bad ? uploadProblem({ name: bad.name, type: bad.type, size: 1 }, true) : picked.length + files.length > max ? `You can add up to ${max} photos.` : null);
    onChange([...files, ...picked.filter((f) => f !== bad)].slice(0, max));
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        {previews.map((u, i) => (
          <span key={u} className="relative">
            <span className="thumb" style={{ width: 64, height: 64 }}>
              {/* eslint-disable-next-line @next/next/no-img-element -- a local preview */}
              <img src={u} alt={`Photo ${i + 1}`} />
            </span>
            <button type="button" className="thumb-x" aria-label={`Remove photo ${i + 1}`} onClick={() => onChange(files.filter((_, j) => j !== i))}>×</button>
          </span>
        ))}
        {files.length < max ? (
          <label className="btn sm cursor-pointer">
            <input type="file" className="sr-only" accept={ACCEPT_PHOTOS} multiple onChange={(e) => { add(e.target.files); e.target.value = ""; }} />
            {files.length ? "Add another" : "Add photos"}
          </label>
        ) : null}
      </div>
      {problem ? <span role="alert" className="text-[12.5px] font-semibold text-[#b42318]">{problem}</span> : null}
    </div>
  );
}
