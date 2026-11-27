// Uploaded files and photos: where they're stored, who can open them, and the records they're
// attached to. Pure functions with tests. Saving the bytes lives in files.ts.
//
// Stored at orgs/{orgId}/{access}/{fileId}/{name}:
//   team    everyone on the team (repair, turnover, listing and safety photos, most documents)
//   office  owners and VAs (an applicant's photo ID and proof of income)
//   owners  owners only (business papers: EIN letter, operating agreement)
// Members' repair photos go to orgs/{orgId}/fromMembers/{uid}/{fileId}/{name}.

import type { AppState, FileAccess, FileRecord } from "./types";
import { dayString } from "./ops";

export const MAX_FILE = 15 * 1024 * 1024;
export const MAX_PHOTO = 8 * 1024 * 1024;
/** Photo types CoBunk takes. Not SVG: it can carry scripts. storage.rules allows the same list. */
export const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif", "image/heic", "image/heif"];
export const ACCEPT_PHOTOS = IMAGE_TYPES.join(",");
export const ACCEPT_FILES = `${ACCEPT_PHOTOS},application/pdf`;

export const ACCESS: Record<FileAccess, { label: string; who: string }> = {
  team: { label: "Everyone on the team", who: "Anyone on your team can open it." },
  office: { label: "Owners and VAs", who: "Only owners and VAs can open it." },
  owners: { label: "Owners only", who: "Only owners can open it." },
};

/** Whether someone with this team role can open a file. With no role (sample mode), yes. */
export function canOpen(access: FileAccess | undefined, role: string | undefined) {
  if (!role || !access || access === "team") return true;
  if (access === "office") return role === "owner" || role === "va";
  return role === "owner";
}

/** A file name that's safe in a storage path: letters, numbers, dots, dashes and underscores. */
export function safeName(full: string) {
  const name = full.split(/[\\/]/).pop() ?? "";
  const dot = name.lastIndexOf(".");
  const ext = dot > 0 ? name.slice(dot + 1).toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 8) : "";
  const base = (dot > 0 ? name.slice(0, dot) : name).normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^\w.-]+/g, "-").replace(/-+/g, "-").replace(/^[-.]+|[-.]+$/g, "").slice(0, 60);
  return `${base || "file"}${ext ? `.${ext}` : ""}`;
}

export function storagePath(orgId: string, access: FileAccess, fileId: string, name: string) {
  return `orgs/${orgId}/${access}/${fileId}/${safeName(name)}`;
}

export function memberPhotoPath(orgId: string, uid: string, fileId: string, name: string) {
  return `orgs/${orgId}/fromMembers/${uid}/${fileId}/${safeName(name)}`;
}

export const isImage = (type?: string) => !!type && IMAGE_TYPES.includes(type);

/** Why a file can't be uploaded, or null if it can. */
export function uploadProblem(f: { name: string; type: string; size: number }, photosOnly = false): string | null {
  const pdf = f.type === "application/pdf";
  if (!isImage(f.type) && !(pdf && !photosOnly)) return photosOnly ? `"${f.name}" isn't a photo.` : `"${f.name}" isn't a photo or a PDF.`;
  const max = photosOnly ? MAX_PHOTO : MAX_FILE;
  if (f.size > max) return `"${f.name}" is ${fileSize(f.size)}. The most is ${fileSize(max)}.`;
  if (!f.size) return `"${f.name}" is empty.`;
  return null;
}

export function fileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} bytes`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** What a file is attached to. */
export type Target = Pick<FileRecord, "houseId" | "personId" | "repairId" | "turnoverId" | "launchId" | "placementId" | "shot" | "check">;

const LINKS = ["repairId", "turnoverId", "launchId", "placementId", "shot", "check"] as const;

/** Files attached to a record. With only a house or person, every file for that house or person. */
export function filesFor(s: AppState, t: Target): FileRecord[] {
  const keys = LINKS.filter((k) => t[k] !== undefined);
  if (!keys.length) return s.files.filter((f) => (t.houseId === undefined || f.houseId === t.houseId) && (t.personId === undefined || f.personId === t.personId));
  return s.files.filter((f) => keys.every((k) => f[k] === t[k]));
}

export type Upload = Target & { id: string; name: string; kind: string; path: string; type: string; size: number; access: FileAccess };

/**
 * Adds an uploaded file and ticks what it proves: a listing shot, a launch or placement check,
 * or one more turnover photo.
 */
export function attachFile(s: AppState, u: Upload, now: string): AppState {
  const rec: FileRecord = { ...u, orgId: s.org.id, addedOn: dayString(new Date(now)), createdAt: now };
  let state: AppState = { ...s, files: [rec, ...s.files] };
  if (u.launchId && (u.shot || u.check)) {
    state = {
      ...state,
      launches: state.launches.map((l) => (l.id !== u.launchId ? l : {
        ...l,
        shots: u.shot ? { ...l.shots, [u.shot]: true } : l.shots,
        checks: u.check ? { ...l.checks, [u.check]: true } : l.checks,
        savedAt: now,
      })),
    };
  }
  if (u.placementId && u.check) {
    state = { ...state, placements: state.placements.map((p) => (p.id === u.placementId ? { ...p, checks: { ...p.checks, [u.check!]: true }, savedAt: now } : p)) };
  }
  if (u.turnoverId && isImage(u.type)) {
    state = { ...state, turnovers: state.turnovers.map((t) => (t.id === u.turnoverId ? { ...t, photos: t.photos + 1 } : t)) };
  }
  return state;
}

/** Removes a file from the list. What it ticked stays ticked. */
export function detachFile(s: AppState, id: string): AppState {
  const f = s.files.find((x) => x.id === id);
  if (!f) return s;
  let state: AppState = { ...s, files: s.files.filter((x) => x.id !== id) };
  if (f.turnoverId && isImage(f.type)) {
    state = { ...state, turnovers: state.turnovers.map((t) => (t.id === f.turnoverId ? { ...t, photos: Math.max(0, t.photos - 1) } : t)) };
  }
  return state;
}
