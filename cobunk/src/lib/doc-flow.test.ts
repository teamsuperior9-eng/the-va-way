import { describe, expect, it } from "vitest";
import { seed } from "./seed";
import { BLANK, planSend, prefill, sendBody, sendPages, signedText, mergeValues } from "./esign";
import { DEFAULT_DOC_SETTINGS, shelfOf, type DocSource } from "./esign-types";
import { addSource, recordCopies, recordSend, recordSignedPdf, setCopyKey } from "./ops-docs";
import { builtInNew } from "./library";
import { fingerprint } from "./signing";
import { BUILT_INS, builtInBody } from "./esign-library";
import {
  checkedText, copiesDue, copyLink, copyMessage, copyRecipients, docTrack, docsFor, isFingerprint, mergeLabel, mergePlan, packetInfo, packetLink, packetMessage,
  packetRoles, packetSigners, packetState, packetTokens, rulesCheck, sendFlags, templateText, templateVersion, verifyCopy, waitingWords, withTypedValues,
} from "./doc-flow";
import type { AppState, Doc } from "./types";

const NOW = "2026-11-27T15:00:00.000Z";
const TODAY = "2026-11-27";
const tok = (c: string) => c.repeat(32);

function member(s: AppState) {
  const a = s.accounts.find((x) => x.personId && x.payer === "member" && !x.endOn)!;
  return { p: s.people.find((x) => x.id === a.personId)!, houseId: a.houseId };
}

function src(s: AppState, body: string, patch: Partial<DocSource> = {}): DocSource {
  return { id: "src-t", orgId: s.org.id, title: "Test", category: "members", body, fields: [], extraPages: 0, roles: ["member"], inOrder: true, createdAt: NOW, updatedAt: NOW, ...patch };
}

/** One of the original documents, saved to the company's library the way Documents does it. */
function fromLibrary(s: AppState, key: string, patch: Partial<DocSource> = {}) {
  const r = addSource(s, builtInNew(s, BUILT_INS.find((t) => t.key === key)!, "https://app.x/form/o"), NOW);
  const source = { ...r.state.docSources.find((x) => x.id === r.id)!, ...patch };
  return { state: { ...r.state, docSources: r.state.docSources.map((x) => (x.id === r.id ? source : x)) }, source };
}

/** Sends the Room Inventory Form (Tanya as the member, then the company) and returns the state and document. */
async function sendInventory(start = seed(), tokens = [tok("A"), tok("B")], docId = "doc-x", patch: Partial<DocSource> = {}) {
  const { state: s0, source } = fromLibrary(start, "lp-40", patch);
  const tanya = s0.people.find((p) => p.id === "p-tanya")!;
  const ctx = { recipients: [{ role: "member" as const, personId: tanya.id, name: tanya.name, email: tanya.email }, { role: "company" as const, name: "Alex Owner" }], houseId: "elm" };
  const fields = prefill(s0, source.fields, ctx, TODAY);
  const body = sendBody(s0, source, ctx, TODAY);
  const hash = await fingerprint(signedText(body, fields, sendPages(source, body)));
  const plan = planSend(s0, { docId, source, ctx, tokens, hash, fields, settings: DEFAULT_DOC_SETTINGS }, NOW);
  return { s: recordSend(s0, plan), doc: plan.doc, plan };
}

const sign = (d: Doc, i: number, at: string): Doc => ({
  ...d, status: d.esign!.signers.every((x, j) => j === i || x.signedAt) ? "signed" : "opened",
  esign: { ...d.esign!, signers: d.esign!.signers.map((x, j) => (j === i ? { ...x, status: "signed", openedAt: at, signedAt: at, signedName: x.name } : x)) },
});

describe("merge fields fill themselves", () => {
  it("fill the message-style {fields} from the person, house and company, and list what's left", () => {
    const base = seed();
    // Late fees are off by default; this company charges one.
    const s = { ...base, settings: { ...base.settings, money: { ...base.settings.money, lateFee: 25 } } };
    const { p, houseId } = member(s);
    const doc = src(s, "Hi {first_name}. The room at {address} is {room_price}. Late fee {late_fee}. Pet deposit {pet_deposit}. From {company}.");
    const ctx = { recipients: [{ role: "member" as const, personId: p.id, name: p.name, email: p.email }], houseId };
    const plan = mergePlan(s, doc, ctx, TODAY);
    const by = Object.fromEntries(plan.items.map((x) => [x.key, x]));
    expect(by.first_name.value).toBe(p.name.split(" ")[0]);
    expect(by.address.filled).toBe(true);
    expect(by.company.value).toBeTruthy();
    expect(plan.missing.map((x) => x.key)).toEqual(["pet_deposit"]);
    expect(mergeLabel("pet_deposit")).toBe("pet deposit");
    expect(mergeLabel("room_price")).toBe("The room's monthly price");
    // Left alone it becomes a blank line; typed in, it's filled.
    expect(sendBody(s, doc, ctx, TODAY)).toContain(`Pet deposit ${BLANK}`);
    expect(sendBody(s, doc, ctx, TODAY, { pet_deposit: "$100" })).toContain("Pet deposit $100.");
    expect(mergePlan(s, doc, ctx, TODAY, { pet_deposit: "$100" }).missing).toEqual([]);
    expect(mergeValues(s, doc, ctx, TODAY).late_fee).toMatch(/^\$/);
  });

  it("highlight fields on the page whose record is empty, and take a typed value for them", () => {
    const { state: s, source } = fromLibrary(seed(), "lp-31");
    const ctx = { recipients: [{ role: "member" as const, name: "Pat Lee" }] };
    const plan = mergePlan(s, source, ctx, TODAY);
    const phone = source.fields.find((f) => f.label === "Phone Number")!.id;
    const item = plan.missing.find((x) => x.key === phone)!;
    expect(item.label).toMatch(/Phone Number/);
    expect(item.signerFills).toBe(true);
    const fields = withTypedValues(prefill(s, source.fields, ctx, TODAY), { [phone]: "(555) 010-2000" });
    expect(fields.find((f) => f.id === phone)!.value).toBe("(555) 010-2000");
    expect(mergePlan(s, source, ctx, TODAY, {}, { [phone]: "(555) 010-2000" }).missing.some((x) => x.key === phone)).toBe(false);
  });
});

describe("rules check", () => {
  it("stops a send for fair housing problems", () => {
    const flags = (t: string) => rulesCheck(t).map((f) => f.text.toLowerCase());
    expect(flags("No section 8.")).toContain("no section 8");
    expect(flags("Women only in this house.")).toContain("women only");
    expect(flags("No felons.")).toContain("no felons");
    expect(flags("Your rent is guaranteed.")).toContain("guaranteed");
    expect(flags("Do you have any disability or medical condition we should know about?").length).toBe(1);
    expect(flags("No pets.")).toEqual(["no pets"]);
    expect(flags("No pets. Assistance animals are always allowed.")).toEqual([]);
    expect(flags("Quiet hours are 10 PM to 7 AM.")).toEqual([]);
  });

  it("passes every CoBunk template", () => {
    const s = seed();
    for (const b of BUILT_INS) expect(rulesCheck(builtInBody(s, b.key)), b.key).toEqual([]);
  });

  it("reads the fields' labels and choices too, and an uploaded PDF's word check until it's reviewed", () => {
    const s = seed();
    const pdfSrc = src(s, "A PDF", { pdf: { fileId: "f", path: "p", name: "x.pdf", size: 1, pages: 1, sha: "a".repeat(64) }, wordingFlags: [{ text: "adults only", why: "w", fix: "f" }] });
    expect(sendFlags(pdfSrc, pdfSrc.body, [])).toHaveLength(1);
    expect(sendFlags({ ...pdfSrc, reviewedAt: NOW }, pdfSrc.body, [])).toHaveLength(0);
    const f = { id: "f1", type: "dropdown" as const, page: 1, x: 0, y: 0, w: 10, h: 3, label: "Income", required: true, role: "member" as const, binding: "none" as const, prefill: "editable" as const, options: ["Job", "No vouchers"] };
    expect(checkedText("Body", [f])).toContain("No vouchers");
    expect(sendFlags(src(s, "Body text that is long enough."), "Body text that is long enough.", [f])).toHaveLength(1);
  });
});

describe("version and fingerprint", () => {
  it("keeps a version number while the template is the same, and moves on when it changes", async () => {
    const s = seed();
    const a = src(s, "First text of the document, long enough.");
    const shaA = await fingerprint(templateText(a));
    const v1 = templateVersion([], a.id, shaA, a.updatedAt);
    expect(v1.n).toBe(1);
    const sent: Doc = { id: "d1", orgId: s.org.id, template: "custom", title: "T", status: "sent", createdAt: NOW, esign: { sourceId: a.id, fields: [], pages: 1, inOrder: true, signers: [], events: [], version: v1 } };
    expect(templateVersion([sent], a.id, shaA, a.updatedAt).n).toBe(1);
    const shaB = await fingerprint(templateText({ ...a, body: `${a.body} Changed.` }));
    expect(shaB).not.toBe(shaA);
    expect(templateVersion([sent], a.id, shaB, NOW).n).toBe(2);
    expect(templateVersion([sent], "other", shaB, NOW).n).toBe(1);
  });

  it("verifies a sent copy against its fingerprint, and catches a changed character", async () => {
    const { doc } = await sendInventory();
    expect(isFingerprint(doc.hash)).toBe(true);
    expect((await verifyCopy(doc, fingerprint)).ok).toBe(true);
    const r = await verifyCopy({ ...doc, body: `${doc.body}.` }, fingerprint);
    expect(r.ok).toBe(false);
    expect(r.expected).toBe(doc.hash);
    expect(isFingerprint("sample")).toBe(false);
  });
});

describe("packets", () => {
  it("make one link per signer that names the rest of their documents, in order", () => {
    const link = packetLink("https://app.x", [tok("A"), tok("B"), tok("C")]);
    expect(link).toBe(`https://app.x/sign/${tok("A")}?packet=${tok("B")}.${tok("C")}`);
    expect(packetLink("https://app.x", [tok("A")])).toBe(`https://app.x/sign/${tok("A")}`);
    expect(packetTokens(tok("A"), `${tok("B")}.${tok("C")}`)).toEqual([tok("A"), tok("B"), tok("C")]);
    expect(packetTokens(tok("A"), `bad.${tok("A")}.<x>`)).toEqual([tok("A")]);
    expect(packetTokens(tok("A"), null)).toEqual([tok("A")]);
    expect(packetTokens(tok("A"), Array.from({ length: 15 }, (_, i) => `${"Q".repeat(31)}${String.fromCharCode(97 + i)}`).join("."))).toHaveLength(10);
  });

  it("group each signer's documents, and are signed once every document is", async () => {
    const one = await sendInventory(seed(), [tok("A"), tok("B")], "doc-1");
    const two = await sendInventory(one.s, [tok("C"), tok("D")], "doc-2");
    const ids = ["doc-1", "doc-2"];
    const docs = [one.doc, two.doc].map((d, i) => ({ ...d, esign: { ...d.esign!, packet: packetInfo("pk", "Owner packet", ids, i) } }));
    const signers = packetSigners(docs);
    expect(signers).toHaveLength(2);
    expect(signers[0].tokens).toEqual([tok("A"), tok("C")]);
    expect(signers[1].tokens).toEqual([tok("B"), tok("D")]);
    expect(signers[0].titles).toHaveLength(2);
    expect(packetState(docs, TODAY)).toMatchObject({ status: "waiting", signed: 0, of: 2 });
    expect(packetState(docs, TODAY).waiting[0]).toBe(signers[0].name);
    const done = docs.map((d) => sign(sign(d, 0, NOW), 1, NOW));
    expect(packetState(done, TODAY)).toMatchObject({ status: "signed", label: "All signed" });
    expect(packetState([done[0], { ...docs[1], status: "declined" }], TODAY).status).toBe("declined");
    expect(packetRoles([{ roles: ["member"], fields: [] }, { roles: ["member", "company"], fields: [] }])).toEqual(["member", "company"]);
    expect(packetMessage(seed(), "Move-in packet", ["Agreement", "House rules"], "Ana Diaz", "L")).toContain("1. Agreement\n2. House rules");
  });
});

describe("the track", () => {
  it("shows Sent → Opened → Signed by them → Signed by you → Copies sent, and who it's waiting on", async () => {
    const { doc } = await sendInventory();
    let t = docTrack(doc, TODAY);
    expect(t.steps.map((x) => x.key)).toEqual(["sent", "opened", "them", "you", "copies"]);
    expect(t.steps.map((x) => x.state)).toEqual(["done", "now", "next", "next", "next"]);
    expect(waitingWords(t)).toMatch(/^Waiting on /);
    const one = sign(doc, 0, "2026-11-27T16:00:00.000Z");
    t = docTrack(one, TODAY);
    expect(t.steps.map((x) => x.state)).toEqual(["done", "done", "done", "now", "next"]);
    expect(waitingWords(t)).toBe("Waiting on you");
    const both = sign(one, 1, "2026-11-27T17:00:00.000Z");
    t = docTrack(both, TODAY);
    expect(t.steps.at(-1)!.state).toBe("now");
    const declined: Doc = { ...doc, status: "declined", esign: { ...doc.esign!, signers: doc.esign!.signers.map((x, i) => (i === 0 ? { ...x, status: "declined", declinedAt: NOW } : x)) } };
    t = docTrack(declined, TODAY);
    expect(t.end?.label).toMatch(/^Declined by /);
    expect(t.steps.find((x) => x.state === "stop")?.key).toBe("opened");
  });

  it("works for documents sent before fields, and on paper", () => {
    const s = seed();
    const paper = s.docs.find((d) => !d.token && !d.esign && d.status === "signed")!;
    expect(docTrack(paper, TODAY).steps.map((x) => x.state)).toEqual(["done", "done"]);
  });
});

describe("documents on a record", () => {
  it("finds a person's, a deal's and an application's documents", async () => {
    const { s, doc } = await sendInventory();
    expect(docsFor(s, { personId: "p-tanya" }).map((d) => d.id)).toContain(doc.id);
    expect(docsFor(s, { personId: "p-gloria" }).map((d) => d.id)).not.toContain(doc.id);
    expect(docsFor(s, { dealId: "d-pine" }).map((d) => d.id)).toContain("doc-pine-lease");
    expect(docsFor(s, { dealId: "d-pine" }).map((d) => d.id)).not.toContain(doc.id);
    expect(docsFor(s, { placementId: "pl-tanya" }).map((d) => d.id)).toEqual(expect.arrayContaining(["doc-tanya-consent", doc.id]));
    expect(docsFor({ ...s, docs: s.docs.map((d) => (d.id === doc.id ? { ...d, dealId: "d-pine" } : d)) }, { placementId: "pl-tanya" }).map((d) => d.id)).not.toContain(doc.id);
  });
});

describe("signed copies", () => {
  it("go once everyone has signed and the signers' copy is saved, to each signer with an email", async () => {
    const { s, doc } = await sendInventory();
    const signed = sign(sign(doc, 0, NOW), 1, NOW);
    let state: AppState = { ...s, docs: s.docs.map((d) => (d.id === doc.id ? signed : d)) };
    expect(copiesDue(signed)).toBe(false);
    const upload = { id: "file-1", name: "x.pdf", kind: "Signed", path: "orgs/o/team/file-1/x.pdf", type: "application/pdf", size: 10, access: "team" as const };
    state = recordSignedPdf(state, doc.id, upload, "f".repeat(64), NOW);
    expect(copiesDue(state.docs.find((d) => d.id === doc.id)!)).toBe(false);
    state = setCopyKey(state, doc.id, tok("K"));
    const ready = state.docs.find((d) => d.id === doc.id)!;
    expect(copiesDue(ready)).toBe(true);
    const to = copyRecipients(state, ready);
    expect(to.map((x) => x.personId)).toEqual(["p-tanya"]);
    const link = copyLink("https://app.x", to[0].signer.token, ready.esign!.signedFile!.copyKey!);
    expect(link).toBe(`https://app.x/sign/${tok("A")}?copy=${tok("K")}`);
    expect(copyMessage(state, ready, to[0].signer.name, link).text).toContain(link);
    state = recordCopies(state, doc.id, [to[0].signer.name], NOW);
    const after = state.docs.find((d) => d.id === doc.id)!;
    expect(copiesDue(after)).toBe(false);
    expect(after.esign!.events.at(-1)!.what).toMatch(/^Signed copies sent: emailed to /);
    expect(docTrack(after, TODAY).steps.every((x) => x.state === "done")).toBe(true);
    expect(recordCopies(state, doc.id, ["again"], NOW)).toBe(state);
  });
});

describe("the library's shelves and the letterhead", () => {
  it("puts every document on its audience's shelf, and anything nobody signs on its own", () => {
    for (const t of BUILT_INS) expect(shelfOf(t.category, t.roles)).toBe(t.roles.length ? t.category : "unsigned");
    const unsigned = BUILT_INS.filter((t) => !t.roles.length).map((t) => t.key);
    expect(unsigned).toEqual(expect.arrayContaining(["lp-06", "lp-22", "lp-34-1"]));
    expect(BUILT_INS.find((t) => t.key === "lp-11")).toMatchObject({ category: "members" });
    // Nothing is described as coming from somewhere else: they're all CoBunk's library.
    expect(BUILT_INS.some((t) => /from the course|Launch Pack|Brandi/i.test(t.what))).toBe(false);
  });

  it("sends a written document without the letterhead when it's turned off", async () => {
    const off = await sendInventory(seed(), [tok("A"), tok("B")], "doc-x", { noLetterhead: true });
    expect(off.doc.esign?.noLetterhead).toBe(true);
    expect(off.plan.requests.every((r) => r.noLetterhead === true)).toBe(true);
    const on = await sendInventory();
    expect(on.doc.esign?.noLetterhead).toBeUndefined();
    expect(on.plan.requests.some((r) => "noLetterhead" in r)).toBe(false);
  });
});
