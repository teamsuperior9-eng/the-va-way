import { describe, expect, it } from "vitest";
import {
  APP_MIN_FILL_MS, APP_WORDS, BLANK_ANSWERS, BLANK_FILLER, QUESTIONS, appIsBot, appTooQuick, applicationProblem, newApplication, readApplication, readPublicApplication,
  type ApplicationInput, type PublicApplicationDoc,
} from "./member-application";
import { LP_FILES } from "../../src/lib/launch-pack-data";

const form: PublicApplicationDoc = { orgId: "sunrise", orgName: "Sunrise", enabled: true, houses: [{ id: "oak", name: "77 Oak Ct", address: "77 Oak Ct, Riverside" }], updatedAt: "" };
const good = (x: Partial<ApplicationInput> = {}, a: Partial<ApplicationInput["answers"]> = {}): ApplicationInput => ({
  orgId: "sunrise", houseId: "oak", byCaseworker: false, caseworker: BLANK_FILLER, textOk: false, website: "", elapsed: APP_MIN_FILL_MS + 1,
  ...x,
  answers: { ...BLANK_ANSWERS, fullName: "Kim Lee", phone: "(951) 555-0101", ack: true, signature: "Kim Lee", signedOn: "2026-11-29", ...a },
});

describe("the Member Application's words", () => {
  it("asks the Launch Pack's questions, word for word and in order", () => {
    const text = LP_FILES.find((f) => f.id === "31")!.text!;
    const labels = QUESTIONS.flatMap((q) => [q.section, ...q.items.map((i) => i.label), ...(q.note ? [q.note] : [])]);
    let at = 0;
    for (const l of [APP_WORDS.intro, APP_WORDS.propertyName, APP_WORDS.propertyAddress, ...labels, APP_WORDS.ack, APP_WORDS.ackText, APP_WORDS.signature, APP_WORDS.date]) {
      const i = text.indexOf(l, l === APP_WORDS.propertyName || l === APP_WORDS.propertyAddress ? 0 : at);
      expect(i, l).toBeGreaterThanOrEqual(0);
      if (l !== APP_WORDS.propertyName && l !== APP_WORDS.propertyAddress) at = i;
    }
  });
});

describe("checking an application", () => {
  it("takes a complete, signed application", () => {
    expect(applicationProblem(good())).toBeNull();
  });

  it("needs a name, a way to reach them and the signed acknowledgment", () => {
    expect(applicationProblem(good({}, { fullName: " " }))).toMatch(/Full Name/);
    expect(applicationProblem(good({}, { phone: "", email: "" }))).toMatch(/Phone Number or an Email/);
    expect(applicationProblem(good({}, { ack: false }))).toMatch(/Acknowledgment/);
    expect(applicationProblem(good({}, { signature: "" }))).toMatch(/Signature/);
    expect(applicationProblem(good({}, { signedOn: "soon" }))).toMatch(/date/);
    expect(applicationProblem(good({}, { email: "nope" }))).toMatch(/Email/);
    expect(applicationProblem(good({}, { dob: "1/2/80" }))).toMatch(/Date of Birth/);
    expect(applicationProblem(good({}, { whyNow: "x".repeat(601) }))).toMatch(/under 600/);
    expect(applicationProblem(good({ orgId: "../x" }))).toMatch(/isn't set up/);
  });

  it("lets a caseworker send it for a client who signs later, with the caseworker's details", () => {
    const cw = { byCaseworker: true, caseworker: { name: "Dana Ruiz", organization: "County VA", email: "dana@county.gov", phone: "" } };
    expect(applicationProblem(good(cw, { ack: false, signature: "", signedOn: "", phone: "", email: "" }))).toBeNull();
    expect(applicationProblem(good({ ...cw, caseworker: { ...cw.caseworker, name: "" } }))).toMatch(/caseworker/);
    expect(applicationProblem(good({ ...cw, caseworker: { ...cw.caseworker, email: "" } }))).toMatch(/your email or phone/);
    // Half signed is still not signed.
    expect(applicationProblem(good(cw, { ack: true, signature: "" }))).toMatch(/Signature/);
  });

  it("spots scripts: the hidden field, and filling it in too fast", () => {
    expect(appIsBot({ website: "spam.biz" })).toBe(true);
    expect(appIsBot({ website: "" })).toBe(false);
    expect(appTooQuick({ elapsed: 500 })).toBe(true);
    expect(appTooQuick({ elapsed: APP_MIN_FILL_MS })).toBe(false);
  });
});

describe("saving an application", () => {
  it("reads only what it knows from whatever is sent", () => {
    const f = readApplication({ orgId: "sunrise", answers: { fullName: "Kim", pets: "maybe", ack: "true", extra: "x" }, byCaseworker: "yes", elapsed: "9" });
    expect(f.answers.fullName).toBe("Kim");
    expect(f.answers.pets).toBe("");
    expect(f.answers.ack).toBe(false);
    expect(f.byCaseworker).toBe(false);
    expect(f.elapsed).toBe(0);
    expect("extra" in f.answers).toBe(false);
  });

  it("trims, takes the property from the company's own list, and drops follow-ups to a no", () => {
    const d = newApplication(good({ houseId: "oak", textOk: true }, { email: " KIM@Example.com ", employed: "no", employedWhere: "Acme", assisted: "yes", assistedBy: "  County VA " }), { id: "a1", now: "2026-11-29T15:00:00.000Z", form });
    expect(d).toMatchObject({ id: "a1", orgId: "sunrise", houseId: "oak", propertyName: "77 Oak Ct", propertyAddress: "77 Oak Ct, Riverside", caseworker: null, textOk: true });
    expect(d.answers.email).toBe("kim@example.com");
    expect(d.answers.employedWhere).toBe("");
    expect(d.answers.assistedBy).toBe("County VA");
    expect(newApplication(good({ houseId: "elsewhere" }), { id: "a2", now: "", form }).houseId).toBe("");
  });

  it("reads the link's settings, dropping anything odd", () => {
    expect(readPublicApplication({ orgId: "other" }, "sunrise")).toBeNull();
    const r = readPublicApplication({ orgId: "sunrise", orgName: "Sunrise", enabled: true, houses: [{ id: "oak", name: "77 Oak Ct", address: "x" }, { id: "../bad" }, "nope"] }, "sunrise");
    expect(r?.houses.map((h) => h.id)).toEqual(["oak"]);
    expect(r?.enabled).toBe(true);
  });
});
