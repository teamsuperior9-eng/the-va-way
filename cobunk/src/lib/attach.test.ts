import { describe, expect, it } from "vitest";
import { seed } from "./seed";
import { attachFile, canOpen, detachFile, filesFor, memberPhotoPath, safeName, storagePath, uploadProblem, type Upload } from "./attach";
import { addMemberRepair, buildPortal } from "./portal";
import type { AppState } from "./types";

const NOW = "2026-11-27T15:00:00.000Z";
const MB = 1024 * 1024;

const up = (s: AppState, over: Partial<Upload>): Upload => ({
  id: "file-new", name: "photo.jpg", kind: "Photos", type: "image/jpeg", size: 2000, access: "team",
  path: storagePath(s.org.id, over.access ?? "team", over.id ?? "file-new", "photo.jpg"), ...over,
});

describe("storage paths", () => {
  it("keep file names safe and short", () => {
    expect(safeName("Kitchen sink (2).JPG")).toBe("Kitchen-sink-2.jpg");
    expect(safeName("../../etc/passwd")).toBe("passwd");
    expect(safeName("C:\\Users\\me\\scan.PDF")).toBe("scan.pdf");
    expect(safeName("résumé.pdf")).toBe("resume.pdf");
    expect(safeName(".hidden")).toBe("hidden");
    expect(safeName("???.png")).toBe("file.png");
    expect(safeName("a".repeat(100) + ".pdf").length).toBeLessThanOrEqual(64);
  });

  it("put each file in its company and access folder", () => {
    expect(storagePath("sunrise", "office", "file-1", "My ID.pdf")).toBe("orgs/sunrise/office/file-1/My-ID.pdf");
    expect(memberPhotoPath("sunrise", "uid9", "file-2", "leak.heic")).toBe("orgs/sunrise/fromMembers/uid9/file-2/leak.heic");
  });
});

describe("what can be uploaded", () => {
  it("takes photos and PDFs up to 15 MB", () => {
    expect(uploadProblem({ name: "a.jpg", type: "image/jpeg", size: 3 * MB })).toBeNull();
    expect(uploadProblem({ name: "a.pdf", type: "application/pdf", size: 14 * MB })).toBeNull();
    expect(uploadProblem({ name: "a.pdf", type: "application/pdf", size: 16 * MB })).toMatch(/16\.0 MB. The most is 15\.0 MB/);
    expect(uploadProblem({ name: "a.docx", type: "application/msword", size: 100 })).toMatch(/isn't a photo or a PDF/);
    expect(uploadProblem({ name: "a.svg", type: "image/svg+xml", size: 100 })).toMatch(/isn't a photo/);
    expect(uploadProblem({ name: "a.jpg", type: "image/jpeg", size: 0 })).toMatch(/empty/);
  });

  it("takes only photos up to 8 MB where only photos go", () => {
    expect(uploadProblem({ name: "a.pdf", type: "application/pdf", size: 100 }, true)).toMatch(/isn't a photo\./);
    expect(uploadProblem({ name: "a.jpg", type: "image/jpeg", size: 9 * MB }, true)).toMatch(/The most is 8\.0 MB/);
  });

  it("lets each role open only its levels", () => {
    expect(canOpen("team", "manager")).toBe(true);
    expect(canOpen("office", "va")).toBe(true);
    expect(canOpen("office", "manager")).toBe(false);
    expect(canOpen("owners", "va")).toBe(false);
    expect(canOpen("owners", "owner")).toBe(true);
    expect(canOpen("owners", undefined)).toBe(true); // sample mode
  });
});

describe("attaching uploads", () => {
  it("ticks the listing shot it's a photo of", () => {
    const s = seed();
    const l = s.launches[0];
    const next = attachFile(s, up(s, { launchId: l.id, houseId: l.houseId, shot: "kitchen" }), NOW);
    expect(next.launches[0].shots.kitchen).toBe(true);
    expect(next.files[0]).toMatchObject({ id: "file-new", orgId: s.org.id, launchId: l.id, shot: "kitchen", addedOn: "2026-11-27" });
    expect(filesFor(next, { launchId: l.id, shot: "kitchen" }).map((f) => f.id)).toEqual(["file-new"]);
    expect(filesFor(next, { launchId: l.id, shot: "bedroom" })).toEqual([]);
  });

  it("ticks a launch or placement check it proves", () => {
    const s = seed();
    const l = s.launches[0];
    const p = s.placements[0];
    let next = attachFile(s, up(s, { launchId: l.id, check: "smoke" }), NOW);
    expect(next.launches[0].checks.smoke).toBe(true);
    next = attachFile(next, up(next, { id: "file-id", placementId: p.id, personId: p.personId, check: "income", access: "office", type: "application/pdf" }), NOW);
    expect(next.placements[0].checks.income).toBe(true);
    expect(filesFor(next, { personId: p.personId }).map((f) => f.id)).toContain("file-id");
  });

  it("counts turnover photos as they're uploaded and removed", () => {
    const s = seed();
    const t = s.turnovers[0];
    const before = t.photos;
    let next = attachFile(s, up(s, { turnoverId: t.id }), NOW);
    next = attachFile(next, up(next, { id: "file-2", turnoverId: t.id, type: "application/pdf" }), NOW);
    expect(next.turnovers[0].photos).toBe(before + 1);
    next = detachFile(next, "file-new");
    expect(next.turnovers[0].photos).toBe(before);
    expect(next.files.some((f) => f.id === "file-new")).toBe(false);
    expect(detachFile(next, "nope")).toBe(next);
  });

  it("lists every file for a house when nothing more is asked", () => {
    const s = seed();
    const h = s.files[0].houseId!;
    expect(filesFor(s, { houseId: h }).every((f) => f.houseId === h)).toBe(true);
  });
});

describe("member repair photos", () => {
  it("go on the repair and show in the member's portal, at most 3", () => {
    const s = seed();
    const a = s.accounts.find((x) => x.personId && x.payer === "member" && !x.endOn)!;
    const paths = [1, 2, 3, 4].map((n) => memberPhotoPath(s.org.id, "uid", `f${n}`, "a.jpg"));
    const next = addMemberRepair(s, a.personId!, { title: "Leak", photos: paths }, NOW);
    expect(next.repairs[0].photos).toEqual(paths.slice(0, 3));
    expect(buildPortal(next, a.personId!)!.repairs[0].photos).toEqual(paths.slice(0, 3));
    const none = addMemberRepair(s, a.personId!, { title: "Leak", photos: [] }, NOW);
    expect("photos" in none.repairs[0]).toBe(false);
  });
});
