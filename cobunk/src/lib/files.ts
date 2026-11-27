// Saving and opening uploaded files.
//   accounts mode  Firebase Storage. Files are read through the storage rules (getBlob), never
//                  through public download links, so a removed teammate loses access at once.
//   sample mode    this browser (IndexedDB), like the sample company itself.
// Paths and who can open what are in attach.ts.

import { deleteObject, getBlob, ref, uploadBytes } from "firebase/storage";
import { firebase } from "./cloud/firebase";
import { isImage } from "./attach";

export type FileMode = "local" | "cloud";

// ---------- sample mode: IndexedDB ----------

const DB = "cobunk-files";
const STORE = "files";

function idb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(DB, 1);
    open.onupgradeneeded = () => open.result.createObjectStore(STORE);
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
}

async function idbDo<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  const db = await idb();
  return new Promise<T>((resolve, reject) => {
    const req = run(db.transaction(STORE, mode).objectStore(STORE));
    req.onsuccess = () => resolve(req.result as T);
    req.onerror = () => reject(req.error);
  }).finally(() => db.close());
}

// ---------- both modes ----------

/** Saves the bytes at `path`. */
export async function saveFile(mode: FileMode, path: string, blob: Blob) {
  if (mode === "cloud") {
    await uploadBytes(ref(firebase().storage, path), blob, { contentType: blob.type || undefined });
  } else {
    await idbDo("readwrite", (s) => s.put(blob, path));
  }
}

const urls = new Map<string, Promise<string>>();

/** A link to the file that works in this tab (kept, so each file is fetched once). */
export function fileUrl(mode: FileMode, path: string): Promise<string> {
  const key = `${mode}:${path}`;
  let url = urls.get(key);
  if (!url) {
    url = (async () => {
      const blob = mode === "cloud" ? await getBlob(ref(firebase().storage, path)) : await idbDo<Blob | undefined>("readonly", (s) => s.get(path));
      if (!blob) throw new Error("This file isn't saved in this browser.");
      return URL.createObjectURL(blob);
    })();
    url.catch(() => urls.delete(key));
    urls.set(key, url);
  }
  return url;
}

/** Deletes the stored bytes. A file that's already gone counts as deleted. */
export async function deleteFile(mode: FileMode, path: string) {
  const key = `${mode}:${path}`;
  const url = urls.get(key);
  urls.delete(key);
  url?.then((u) => URL.revokeObjectURL(u)).catch(() => {});
  if (mode === "cloud") {
    try {
      await deleteObject(ref(firebase().storage, path));
    } catch (e) {
      if ((e as { code?: string }).code !== "storage/object-not-found") throw e;
    }
  } else {
    await idbDo("readwrite", (s) => s.delete(path));
  }
}

/**
 * Phone photos are often 4–10 MB. Big photos are shrunk to 1600 px on the long side, which keeps
 * them sharp on screen and quick to open. Other files are left as they are.
 */
export async function shrinkImage(file: File, longSide = 1600): Promise<File> {
  if (!isImage(file.type) || file.type === "image/gif" || file.type === "image/svg+xml") return file;
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, longSide / Math.max(bmp.width, bmp.height));
    if (scale === 1 && file.size < 1.5 * 1024 * 1024) {
      bmp.close();
      return file;
    }
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    bmp.close();
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.82));
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], file.name.replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg" });
  } catch {
    // A format this browser can't draw (HEIC on some browsers): keep the original.
    return file;
  }
}

/** A short message for a failed upload or open. */
export function fileError(e: unknown) {
  const code = (e as { code?: string }).code ?? "";
  if (code === "storage/unauthorized") return "You don't have access to that file.";
  if (code === "storage/object-not-found") return "That file was removed.";
  if (code === "storage/retry-limit-exceeded" || code === "storage/canceled") return "The upload didn't finish. Check your connection and try again.";
  if (code === "storage/quota-exceeded") return "File storage is full.";
  return (e as Error)?.message || "Something went wrong with that file.";
}
