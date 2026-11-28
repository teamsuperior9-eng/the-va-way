import { describe, expect, it } from "vitest";
import { seed } from "./seed";
import { checkAd } from "./listing";
import {
  BLANK, auditTrail, bindingValue, brandOf, readinessWarnings, cleanImport, fillTokens, importKind, layoutFor, newField, pageCount, placeField, planSend, readiness, recipientProblem,
  reminderDue, sendBody, signedText, signingProblems, stageOf, tabOrder, tokensIn, valuesToSave, wordingFlags,
} from "./esign";
import { DEFAULT_DOC_SETTINGS, type DocSource } from "./esign-types";
import { addField, addSource, alignFields, duplicateSource, initialsEveryPage, moveRole, recordSend, removeRole, removeSource, updateField, voidDoc } from "./ops-docs";
import { setProfile } from "./company-profile";
import { applySignatures, fingerprint, toSignFor, type SignRequest } from "./signing";
import { BUILT_INS, builtInBody } from "./esign-library";
import { fromSaved } from "./migrate";

const NOW = "2026-11-27T15:00:00.000Z";
const T1 = "A".repeat(32);
const T2 = "B".repeat(32);

function member(s: ReturnType<typeof seed>) {
  const a = s.accounts.find((x) => x.personId && x.payer === "member" && !x.endOn)!;
  const p = s.people.find((x) => x.id === a.personId)!;
  return { p, houseId: a.houseId };
}

async function sentPermission() {
  const s = seed();
  const src = s.docSources.find((x) => x.id === "src-permission")!;
  const landlord = s.people.find((p) => p.id === "p-gloria")!;
  const ctx = { recipients: [{ role: "landlord" as const, personId: landlord.id, name: landlord.name, email: landlord.email }, { role: "company" as const, name: "Alex Owner" }], houseId: "pine" };
  const plan = { docId: "doc-x", source: src, ctx, tokens: [T1, T2], fields: src.fields, settings: { ...DEFAULT_DOC_SETTINGS, expireDays: 10 } };
  const body = sendBody(s, src, ctx, "2026-11-27");
  const hash = await fingerprint(signedText(body, plan.fields, 1));
  const p = planSend(s, { ...plan, hash }, NOW);
  return { s: recordSend(s, p), p };
}

describe("pages", () => {
  it("keep paragraphs whole and run long text onto more pages, with the signature blocks after it", () => {
    expect(pageCount("Short.", 0)).toBe(1);
    const para = "word ".repeat(400).trim();
    const text = [para, para, para].join("\n\n");
    const l = layoutFor(text, ["member", "company"]);
    expect(l.pages.length).toBeGreaterThanOrEqual(2);
    const words = l.pages.flatMap((p) => p.runs.filter((r) => r.text === "word" || r.text.startsWith("word")).map((r) => r.text.split(/\s+/).length)).reduce((a, b) => a + b, 0);
    expect(words).toBe(1200);
    expect(l.slots.filter((x) => x.kind === "signature")).toHaveLength(2);
    expect(pageCount(text, 2, ["member"])).toBe(layoutFor(text, ["member"]).pages.length + 2);
    const many = layoutFor("word ".repeat(9000));
    expect(many.pages.length).toBeGreaterThan(3);
  });

  it("place fields inside the page and move through them top to bottom", () => {
    const f = newField("f", "signature", "member", 1, 99, 99);
    expect(f.x + f.w).toBeLessThanOrEqual(100);
    expect(f.y + f.h).toBeLessThanOrEqual(100);
    expect(placeField(f, { x: -20, page: 9 }, 2)).toMatchObject({ x: 0, page: 2 });
    const order = tabOrder([{ page: 2, x: 0, y: 0, id: "c" }, { page: 1, x: 50, y: 10, id: "b" }, { page: 1, x: 5, y: 10, id: "a" }]);
    expect(order.map((x) => x.id)).toEqual(["a", "b", "c"]);
  });
});

describe("the company profile", () => {
  const withProfile = () => setProfile(seed(), {
    displayName: "Pine Street Homes", legalName: "Pine Street Homes LLC", street: "9 Birch Ln", city: "Columbia", state: "SC", zip: "29201",
    phone: "(803) 555-0100", email: "hello@pinestreet.test", website: "pinestreet.test", signerName: "Dana Reyes", signerTitle: "Managing member", accent: "#1f4d3a",
    logo: { dataUrl: "data:image/png;base64,iVBORw0KGgo=", width: 120, height: 40 },
  });
  it("fills company fields from the profile, not the account name", () => {
    const s = withProfile();
    const ctx = { recipients: [] };
    expect(bindingValue(s, "company.name", "member", ctx, "2026-11-27")).toBe("Pine Street Homes");
    expect(bindingValue(s, "company.legalName", "member", ctx, "2026-11-27")).toBe("Pine Street Homes LLC");
    expect(bindingValue(s, "company.address", "member", ctx, "2026-11-27")).toBe("9 Birch Ln, Columbia, SC 29201");
    expect(bindingValue(s, "company.signer", "member", ctx, "2026-11-27")).toBe("Dana Reyes");
    expect(bindingValue(s, "company.signerTitle", "member", ctx, "2026-11-27")).toBe("Managing member");
    expect(bindingValue(s, "company.phone", "member", ctx, "2026-11-27")).toBe("(803) 555-0100");
  });
  it("fills {tokens} in the text from the profile when sent", () => {
    const s = withProfile();
    const src = { body: "Between {company_legal_name} ({company}) of {company_address}. Call {phone}. Signed by {signer_name}, {signer_title}.", roles: ["member" as const], fields: [] };
    expect(sendBody(s, src, { recipients: [] }, "2026-11-27")).toBe("Between Pine Street Homes LLC (Pine Street Homes) of 9 Birch Ln, Columbia, SC 29201. Call (803) 555-0100. Signed by Dana Reyes, Managing member.");
  });
  it("copies the letterhead and the signers onto the document and every link when sent", async () => {
    const s = withProfile();
    const src = s.docSources.find((x) => x.id === "src-permission")!;
    const ctx = { recipients: [{ role: "landlord" as const, name: "Gloria T." }, { role: "company" as const, name: "Dana Reyes" }] };
    const p = planSend(s, { docId: "d1", source: src, ctx, tokens: [T1, T2], fields: src.fields, settings: DEFAULT_DOC_SETTINGS, hash: "0".repeat(64) }, NOW);
    expect(p.doc.esign?.brand).toEqual(brandOf(s));
    expect(p.doc.esign?.brand?.logo?.dataUrl).toMatch(/^data:image\/png/);
    expect(p.doc.esign?.roles).toEqual(["landlord", "company"]);
    for (const r of p.requests) expect(r).toMatchObject({ brand: { legalName: "Pine Street Homes LLC", accent: "#1f4d3a" }, roles: ["landlord", "company"] });
  });
});

describe("source documents", () => {
  it("are ready only with text and a signature field for every signer", () => {
    const s = seed();
    const r = addSource(s, { title: "Pet agreement", body: "Pets are welcome with a signed agreement and a deposit.", roles: ["member", "company"] }, NOW);
    const src = r.state.docSources.find((x) => x.id === r.id)!;
    expect(readiness(src)).toContain("Add a signature field for member.");
    const withSig = addField(r.state, r.id, newField("f1", "signature", "member", 1, 30, 80), NOW);
    const both = addField(withSig, r.id, newField("f2", "signature", "company", 1, 70, 80), NOW);
    expect(readiness(both.docSources.find((x) => x.id === r.id)!)).toEqual([]);
    const bad = updateField(both, r.id, "f1", { label: " " }, NOW);
    expect(readiness(bad.docSources.find((x) => x.id === r.id)!)).toContain("Every field needs a label.");
  });

  it("start from a template with a name, signature and date for each signer", () => {
    const s = seed();
    const r = addSource(s, { title: "Company lease", body: builtInBody(s, "lease"), template: "lease", starter: true }, NOW);
    const src = r.state.docSources.find((x) => x.id === r.id)!;
    expect(src.roles).toEqual(["landlord", "company"]);
    expect(src.fields.filter((f) => f.type === "signature").map((f) => f.role)).toEqual(["landlord", "company"]);
    expect(readiness(src)).toEqual([]);
  });

  it("change signing order, drop a signer with their fields, and duplicate", () => {
    const s = seed();
    const moved = moveRole(s, "src-permission", "company", -1, NOW);
    expect(moved.docSources.find((x) => x.id === "src-permission")!.roles).toEqual(["company", "landlord"]);
    const dropped = removeRole(s, "src-permission", "company", NOW).docSources.find((x) => x.id === "src-permission")!;
    expect(dropped.fields.some((f) => f.role === "company")).toBe(false);
    const d = duplicateSource(s, "src-rules", NOW);
    const copy = d.state.docSources.find((x) => x.id === d.id)!;
    expect(copy.title).toBe("House rules acknowledgment (copy)");
    expect(copy.fields.map((f) => f.id)).not.toContain("fr-1");
  });

  it("include the built-in starter documents with their lawyer chip and signers", () => {
    const app = BUILT_INS.find((b) => b.key === "member-application")!;
    expect(app.roles).toEqual(["member"]);
    expect(BUILT_INS.find((b) => b.key === "parking-license")).toMatchObject({ status: "lawyer", roles: ["member", "company"] });
    expect(BUILT_INS.find((b) => b.key === "house-info-sheet")!.roles).toEqual([]);
    const s = seed();
    const body = builtInBody(s, "member-application", { applicationLink: "https://cobunk.com/form/x" });
    expect(body).toContain(s.org.name);
    expect(tokensIn(body)).toEqual(["room_price"]);
  });
});

describe("merge fields", () => {
  it("fill in from the records when sent, and leave a blank for what they don't know", () => {
    expect(fillTokens("Hi {first_name}, {tour_time}", { first_name: "Ana" })).toBe("Hi Ana, {tour_time}");
    expect(fillTokens("Hi {first_name}, {tour_time}", { first_name: "Ana" }, true)).toBe(`Hi Ana, ${BLANK}`);
    const s = seed();
    const { p, houseId } = member(s);
    const src = { body: "Dear {first_name}: {house_address} is {room_price}. Call {phone}.", roles: ["member" as const], fields: [] };
    const text = sendBody(s, src, { recipients: [{ role: "member", personId: p.id, name: p.name }], houseId }, "2026-11-27");
    expect(text).toContain(p.name.split(" ")[0]);
    expect(text).toContain(s.houses.find((h) => h.id === houseId)!.address);
    expect(text).toMatch(/\$[\d,]+ a month/);
    expect(text).toContain(`Call ${BLANK}.`);
  });
});

describe("importing the company's own templates", () => {
  it("keeps headings, paragraphs and blanks from pasted or uploaded text", () => {
    const md = "# Lease addendum\n\n## Parking\n\nYou **agree** to park in __________ only.\n\n\n\n- one\n* two\n\n---\n\nName: __________";
    const r = cleanImport(md, "md");
    expect(r.text).toBe("# Lease addendum\n\n## Parking\n\nYou agree to park in __________ only.\n\n• one\n• two\n\nName: __________");
    const html = "<html><head><style>p{}</style></head><body><h1>Rules &amp; Notes</h1><p>Line one<br>Line two</p><script>alert(1)</script><ul><li>A</li></ul><p>Sign: ____</p></body></html>";
    const h = cleanImport(html, "html").text;
    expect(h).toBe("# Rules & Notes\n\nLine one\nLine two\n\n• A\n\nSign: ____");
    expect(cleanImport("a\u0000b\r\n\tc").text).toBe("ab\n    c");
    expect(importKind("Course Lesson 3.MD")).toBe("md");
    expect(importKind("scan.pdf")).toBeNull();
  });

  it("keeps the first 60,000 characters of a very long file and says so", () => {
    const long = Array.from({ length: 2000 }, (_, i) => `Paragraph ${i} ${"text ".repeat(10)}`).join("\n\n");
    const r = cleanImport(long);
    expect(r.cut).toBe(true);
    expect(r.text.length).toBeLessThanOrEqual(60000);
  });

  it("flags fair housing wording to look at, without blocking", () => {
    const flags = wordingFlags("Adults only. No Section 8. No felons. Great for young professionals.", checkAd);
    expect(flags.map((f) => f.text.toLowerCase())).toEqual(expect.arrayContaining(["no section 8", "no felons", "young professionals", "adults only"]));
    expect(wordingFlags("Quiet hours are 10 PM to 7 AM.", checkAd)).toEqual([]);
  });
});

describe("sending and signing", () => {
  it("makes one link per signer, in order, with the fields and the last day", async () => {
    const { s, p } = await sentPermission();
    expect(p.requests).toHaveLength(2);
    expect(p.requests[1].after).toBe(T1);
    expect(p.requests[0].after).toBeUndefined();
    expect(p.requests[0].expiresAt).toBe("2026-12-07T23:59:59.000Z");
    expect(p.requests[0].fields).toHaveLength(8);
    expect(p.doc.personId).toBe("p-gloria");
    expect(stageOf(s.docs[0], "2026-11-27")).toBe("sent");
    expect(stageOf(s.docs[0], "2026-12-08")).toBe("expired");
    expect(recipientProblem(["landlord", "company"], [{ role: "landlord", name: "Gloria T." }])).toBe("Choose who signs as your company.");
  });

  it("checks what a signer filled in, and saves typed initials", () => {
    const src = seed().docSources.find((x) => x.id === "src-parking")!;
    const a = { name: "Ana Diaz", values: {}, method: "typed" as const, agreed: false };
    const problems = signingProblems(src.fields, "member", a, true);
    expect(problems).toEqual(["Fill in “Member name”.", "Choose one for “Do you have a vehicle?”.", "Tick the box to agree to sign electronically."]);
    const ok = { ...a, agreed: true, values: { "fk-1": "Ana Diaz", "fk-3": "Yes", "fk-2": "555" } };
    expect(signingProblems(src.fields, "member", ok, true)).toEqual(["Check the phone number in “Phone”."]);
    const rules = seed().docSources.find((x) => x.id === "src-rules")!;
    expect(valuesToSave(rules.fields, "member", { name: "Ana María Diaz", values: { "fr-1": "yes", "fr-4": "Ana María Diaz" }, method: "typed", agreed: true })).toEqual({ "fr-1": "yes", "fr-4": "Ana María Diaz", "fr-5": "AMD" });
  });

  it("copies each signature onto the document, and completes it when everyone has signed", async () => {
    const { s, p } = await sentPermission();
    const r1: SignRequest = { ...p.requests[0], openedAt: "2026-11-27T16:00:00.000Z" };
    let state = applySignatures(s, [r1], NOW);
    expect(state.docs[0].status).toBe("opened");
    expect(applySignatures(state, [r1], NOW)).toBe(state);
    const signed1: SignRequest = { ...r1, signedAt: "2026-11-27T16:05:00.000Z", signedName: "Gloria T.", method: "typed", values: { "fp-4": "Gloria T." } };
    state = applySignatures(state, [signed1], NOW);
    expect(stageOf(state.docs[0], "2026-11-27")).toBe("waiting_for_others");
    const signed2: SignRequest = { ...p.requests[1], signedAt: "2026-11-27T17:00:00.000Z", signedName: "Alex Owner", method: "drawn", signature: "data:image/png;base64,AAAA" };
    state = applySignatures(state, [signed1, signed2], NOW);
    const d = state.docs[0];
    expect(d.status).toBe("signed");
    expect(d.esign!.signers[1].signature).toBe("data:image/png;base64,AAAA");
    expect(state.activities[0].id).toBe("a-sign-doc-x");
    const trail = auditTrail(d).map((x) => x.what);
    expect(trail).toEqual(["Created", "Sent for signing", "Opened (landlord / owner)", "Signed (landlord / owner, typed signature)", "Signed (your company, drawn signature)", "Completed: everyone signed"]);
  });

  it("marks a declined document, and voids one that isn't finished", async () => {
    const { s, p } = await sentPermission();
    const declined = applySignatures(s, [{ ...p.requests[0], declinedAt: "2026-11-27T16:00:00.000Z", declineReason: "Wrong address" }], NOW);
    expect(declined.docs[0].status).toBe("declined");
    const voided = voidDoc(s, "doc-x", NOW);
    expect(voided.docs[0].status).toBe("voided");
    expect(voided.docs[0].esign!.voidedAt).toBe(NOW);
  });

  it("shows a member their documents to sign in the member app", async () => {
    const s = seed();
    const { p } = member(s);
    const src: DocSource = s.docSources.find((x) => x.id === "src-rules")!;
    const plan = planSend(s, { docId: "doc-m", source: src, ctx: { recipients: [{ role: "member", personId: p.id, name: p.name }] }, tokens: [T1], hash: "a".repeat(64), fields: src.fields, settings: DEFAULT_DOC_SETTINGS }, NOW);
    const list = toSignFor(recordSend(s, plan), p.id);
    expect(list).toContainEqual({ token: T1, title: src.title, sentOn: "2026-11-27" });
  });

  it("knows when a reminder is due by the settings", async () => {
    const { s } = await sentPermission();
    const d = s.docs[0];
    expect(reminderDue(d, DEFAULT_DOC_SETTINGS, "2026-11-28")).toBe(false);
    expect(reminderDue(d, DEFAULT_DOC_SETTINGS, "2026-11-29")).toBe(true);
    expect(reminderDue({ ...d, remindedOn: "2026-11-29", esign: { ...d.esign!, reminders: 3 } }, DEFAULT_DOC_SETTINGS, "2026-12-05")).toBe(false);
  });
});

describe("saved data", () => {
  it("gets the sample source documents if it was saved before they existed", () => {
    const old = { ...seed() } as Record<string, unknown>;
    delete old.docSources;
    expect(fromSaved(old)!.docSources.length).toBeGreaterThan(0);
  });
});

describe("lining up fields", () => {
  it("aligns the chosen fields with the first one, and puts initials on every page once", () => {
    const s = seed();
    const r = addSource(s, { title: "Rules", body: "HOUSE RULES\n\n" + "1. Quiet hours after ten at night on weeknights.\n\n".repeat(60), roles: ["member"] }, NOW);
    let st = addField(r.state, r.id, { ...newField("a", "text", "member", 1, 30, 40), x: 20, y: 40 }, NOW);
    st = addField(st, r.id, { ...newField("b", "text", "member", 1, 60, 50), x: 44, y: 52, w: 12 }, NOW);
    const get = (x: typeof st, id: string) => x.docSources.find((d) => d.id === r.id)!.fields.find((f) => f.id === id)!;
    expect(get(alignFields(st, r.id, ["a", "b"], "left", NOW), "b").x).toBe(20);
    expect(get(alignFields(st, r.id, ["a", "b"], "top", NOW), "b").y).toBe(40);
    expect(get(alignFields(st, r.id, ["a", "b"], "size", NOW), "b").w).toBe(get(st, "a").w);
    let n = 0;
    const once = initialsEveryPage(st, r.id, "member", NOW, () => `i${++n}`);
    const src = once.docSources.find((d) => d.id === r.id)!;
    const pages = pageCount(src.body, src.extraPages, src.roles);
    expect(pages).toBeGreaterThan(1);
    const ini = src.fields.filter((f) => f.type === "initials");
    expect(ini.map((f) => f.page)).toEqual(Array.from({ length: pages }, (_, i) => i + 1));
    expect(new Set(ini.map((f) => `${f.x},${f.y},${f.w},${f.h}`)).size).toBe(1);
    expect(initialsEveryPage(once, r.id, "member", NOW).docSources.find((d) => d.id === r.id)!.fields.filter((f) => f.type === "initials")).toHaveLength(pages);
  });

  it("removes an uploaded template's file with it, unless another template uses it", () => {
    const s = seed();
    const pdf = { fileId: "file-t1", path: "orgs/x/files/t1.pdf", name: "t1.pdf", size: 10, pages: 1, sha: "0".repeat(64) };
    const withFile = { ...s, files: [...s.files, { ...s.files[0], id: "file-t1" }] };
    const a = addSource(withFile, { title: "A", body: "An uploaded PDF.", pdf }, NOW);
    const b = addSource(a.state, { title: "B", body: "An uploaded PDF.", pdf }, NOW);
    expect(removeSource(b.state, a.id).files.some((f) => f.id === "file-t1")).toBe(true);
    expect(removeSource(removeSource(b.state, a.id), b.id).files.some((f) => f.id === "file-t1")).toBe(false);
  });
});

describe("the sample documents", () => {
  it("place their fields on the layout's lines, off the text", () => {
    for (const src of seed().docSources) expect(readinessWarnings(src)).toEqual([]);
  });
  it("have a signed sample whose fingerprint matches its text, so its signed PDF can be made", async () => {
    const d = seed().docs.find((x) => x.id === "doc-rules-signed")!;
    expect(await fingerprint(signedText(d.body!, d.esign!.fields, d.esign!.pages))).toBe(d.hash);
  });
});
