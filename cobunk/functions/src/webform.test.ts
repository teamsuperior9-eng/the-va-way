import { describe, expect, it } from "vitest";
import {
  APPLICATION_LIMITS, IP_HOUR_LIMIT, LIMITS, MIN_FILL_MS, dayOf, formProblem, formSettingsProblem, hourOf, ipHashInput, isBot, newInquiry,
  okDay, readApplication, readReferral,
  formTheme, nextWindowCount, okHex, okHttps, readForm, readInput, textOn, tooQuick, type WebFormInput,
} from "./webform";

const base: WebFormInput = {
  orgId: "fortwell-a1b2", kind: "room", name: "Kim Lee", email: "kim@mail.test", phone: "", moveIn: "", city: "",
  message: "", textOk: false, website: "", elapsed: 9000,
};
const f = (x: Partial<WebFormInput>) => ({ ...base, ...x });

describe("readInput", () => {
  it("keeps only strings, a real true for texts, and a number for the time taken", () => {
    const r = readInput({ orgId: "o", kind: 3, name: ["x"], textOk: "yes", elapsed: "9000", extra: "dropped" });
    expect(r).toEqual({ orgId: "o", kind: "", name: "", email: "", phone: "", moveIn: "", city: "", message: "", website: "", textOk: false, elapsed: 0 });
    expect(readInput({ textOk: true, elapsed: 4000 })).toMatchObject({ textOk: true, elapsed: 4000 });
    expect(readInput(null).orgId).toBe("");
    expect(readInput("nope").kind).toBe("");
  });
});

describe("formProblem", () => {
  it("passes a complete message", () => {
    expect(formProblem(base)).toBeNull();
    expect(formProblem(f({ email: "", phone: "(555) 201-3344", textOk: true }))).toBeNull();
    expect(formProblem(f({ kind: "landlord", city: "Fresno" }))).toBeNull();
  });

  it("needs a company, a kind and a name", () => {
    expect(formProblem(f({ orgId: "" }))).toMatch(/isn't set up/);
    expect(formProblem(f({ orgId: "a/b" }))).toMatch(/isn't set up/);
    expect(formProblem(f({ kind: "investor" }))).toMatch(/what brings you/);
    expect(formProblem(f({ name: "   " }))).toMatch(/your name/);
    expect(formProblem(f({ name: "x".repeat(LIMITS.name + 1) }))).toMatch(/under 80/);
  });

  it("needs an email or a phone, and checks each", () => {
    expect(formProblem(f({ email: "", phone: "" }))).toMatch(/email or a phone/);
    expect(formProblem(f({ email: "kim@" }))).toMatch(/email address/);
    expect(formProblem(f({ email: "", phone: "555-1234" }))).toMatch(/phone number/);
    expect(formProblem(f({ email: "", phone: "call me maybe 5552013344" }))).toMatch(/phone number/);
  });

  it("only takes texts with a phone number", () => {
    expect(formProblem(f({ textOk: true }))).toMatch(/phone number to get texts/);
  });

  it("checks the move-in choice and the city, and caps the message", () => {
    expect(formProblem(f({ moveIn: "Tomorrow" }))).toMatch(/move in/);
    expect(formProblem(f({ moveIn: "Within 30 days" }))).toBeNull();
    expect(formProblem(f({ kind: "landlord", city: "x".repeat(61) }))).toMatch(/city/);
    expect(formProblem(f({ message: "x".repeat(1000) }))).toBeNull();
    expect(formProblem(f({ message: "x".repeat(1001) }))).toMatch(/1,000/);
  });
});

describe("bots", () => {
  it("are caught by the hidden field and by speed", () => {
    expect(isBot(f({ website: "http://spam.test" }))).toBe(true);
    expect(isBot(base)).toBe(false);
    expect(tooQuick(f({ elapsed: MIN_FILL_MS - 1 }))).toBe(true);
    expect(tooQuick(f({ elapsed: NaN }))).toBe(true);
    expect(tooQuick(f({ elapsed: MIN_FILL_MS }))).toBe(false);
  });
});

describe("newInquiry", () => {
  it("trims, cuts to size and keeps only the fields for its kind", () => {
    const d = newInquiry(f({ name: "  Kim   Lee ", email: " Kim@Mail.TEST ", moveIn: "Now", city: "Fresno", message: "  Hi\r\n\r\n\r\n\r\nthere  " }), { id: "w1", now: "2026-11-28T10:00:00.000Z" });
    expect(d).toEqual({ id: "w1", orgId: "fortwell-a1b2", kind: "room", name: "Kim Lee", email: "kim@mail.test", phone: "", moveIn: "Now", city: "", message: "Hi\n\nthere", textOk: false, createdAt: "2026-11-28T10:00:00.000Z" });
    const l = newInquiry(f({ kind: "landlord", moveIn: "Now", city: " Fresno ", phone: "5552013344", textOk: true }), { id: "w2", now: "t" });
    expect(l).toMatchObject({ kind: "landlord", moveIn: "", city: "Fresno", textOk: true });
    expect(newInquiry(f({ textOk: true, phone: "" }), { id: "w3", now: "t" }).textOk).toBe(false);
    expect(newInquiry(f({ message: "y".repeat(5000) }), { id: "w4", now: "t" }).message).toHaveLength(1000);
  });
});

describe("the public form settings", () => {
  it("accept https links and hex colours only", () => {
    expect(okHttps("https://fortwell.test/privacy")).toBe(true);
    expect(okHttps("http://fortwell.test/privacy")).toBe(false);
    expect(okHttps("javascript:alert(1)")).toBe(false);
    expect(okHttps('https://x.test/"><script>')).toBe(false);
    expect(okHex("#1d4634")).toBe(true);
    expect(okHex("red")).toBe(false);
    expect(okHex("#1d463")).toBe(false);
    expect(formSettingsProblem({ privacyUrl: "", termsUrl: "", accent: "" })).toBeNull();
    expect(formSettingsProblem({ privacyUrl: "http://a.test", termsUrl: "", accent: "" })).toMatch(/privacy/);
    expect(formSettingsProblem({ privacyUrl: "", termsUrl: "ftp://a", accent: "" })).toMatch(/terms/);
    expect(formSettingsProblem({ privacyUrl: "", termsUrl: "", accent: "blue" })).toMatch(/colour/);
  });

  it("are read safely, for the right company only", () => {
    const raw = { orgId: "o1", orgName: "Fortwell Living", enabled: true, privacyUrl: "https://f.test/p", termsUrl: "javascript:x", accent: "#123456", updatedAt: "t" };
    expect(readForm(raw, "o1")).toEqual({ ...raw, termsUrl: "" });
    expect(readForm(raw, "o2")).toBeNull();
    expect(readForm(undefined, "o1")).toBeNull();
    expect(readForm({ ...raw, enabled: "true" }, "o1")?.enabled).toBe(false);
  });
});

describe("limits", () => {
  it("count per window and stop at the limit", () => {
    expect(nextWindowCount(undefined, "2026-11-28", 3)).toBe(1);
    expect(nextWindowCount({ window: "2026-11-28", count: 2 }, "2026-11-28", 3)).toBe(3);
    expect(nextWindowCount({ window: "2026-11-28", count: 3 }, "2026-11-28", 3)).toBeNull();
    expect(nextWindowCount({ window: "2026-11-27", count: 99 }, "2026-11-28", 3)).toBe(1);
    expect(nextWindowCount({ window: "2026-11-28T10", count: IP_HOUR_LIMIT }, "2026-11-28T10", IP_HOUR_LIMIT)).toBeNull();
    expect(dayOf("2026-11-28T10:11:12.000Z")).toBe("2026-11-28");
    expect(hourOf("2026-11-28T10:11:12.000Z")).toBe("2026-11-28T10");
  });

  it("hash the address with a salt and the hour, never on its own", () => {
    expect(ipHashInput("s", " 203.0.113.9 ", "2026-11-28T10")).toBe("s|2026-11-28T10|203.0.113.9");
    expect(ipHashInput("s", "203.0.113.9", "2026-11-28T10")).not.toBe(ipHashInput("s", "203.0.113.9", "2026-11-28T11"));
  });
});

describe("formTheme", () => {
  const q = (s: string) => new URLSearchParams(s);
  it("takes hex colours and a radius from the address, and ignores anything else", () => {
    expect(formTheme(q("accent=%231D4634&ink=%2317251d&bg=%23f5efe4&radius=16"))).toEqual({ accent: "#1d4634", onAccent: "#ffffff", ink: "#17251d", bg: "#f5efe4", radius: 16 });
    expect(formTheme(q("accent=red&ink=url(x)&bg=%23fff&radius=99"))).toEqual({ accent: "#1d4634", onAccent: "#ffffff", ink: "#17251d", bg: "transparent", radius: 12 });
    expect(formTheme(q("radius=-1")).radius).toBe(12);
    expect(formTheme(q("radius=0")).radius).toBe(0);
  });
  it("falls back to the company's colour, with readable text on it", () => {
    expect(formTheme(q(""), "#ffd45e")).toMatchObject({ accent: "#ffd45e", onAccent: "#111111" });
    expect(formTheme(q("accent=%23123456"), "#ffd45e").accent).toBe("#123456");
    expect(textOn("#ffffff")).toBe("#111111");
    expect(textOn("#000000")).toBe("#ffffff");
  });
});

describe("readApplication", () => {
  const app = {
    version: 1,
    sections: [
      { title: " Personal   Information ", answers: [{ q: " First Name ", a: " Marcus " }, { q: "Email Address", a: "" }] },
      { title: "Empty", answers: [{ q: "Nothing", a: "   " }] },
      { title: "Housing", answers: [{ q: "Room Type Preference", a: "Private Room" }] },
    ],
  };

  it("keeps sections and answers in order, drops empty ones, and trims", () => {
    expect(readApplication(app)).toEqual({
      version: 1,
      sections: [
        { title: "Personal Information", answers: [{ q: "First Name", a: "Marcus" }] },
        { title: "Housing", answers: [{ q: "Room Type Preference", a: "Private Room" }] },
      ],
    });
  });

  it("gives nothing back for anything that isn't an application", () => {
    expect(readApplication(undefined)).toBeUndefined();
    expect(readApplication("nope")).toBeUndefined();
    expect(readApplication({ sections: "no" })).toBeUndefined();
    expect(readApplication({ sections: [1, null, { title: "" }] })).toBeUndefined();
    expect(readApplication({ sections: [{ title: "About You", answers: [] }] })).toBeUndefined();
  });

  it("cuts each answer and the whole application to size", () => {
    const long = readApplication({ sections: [{ title: "About You", answers: [{ q: "Tell us", a: "x".repeat(2000) }] }] });
    expect(long!.sections[0].answers[0].a).toHaveLength(APPLICATION_LIMITS.answer);
    const many = readApplication({
      sections: Array.from({ length: 10 }, (_, i) => ({
        title: `Section ${i}`,
        answers: Array.from({ length: 10 }, (_, j) => ({ q: `Q${j}`, a: "y".repeat(400) })),
      })),
    });
    const total = many!.sections.reduce((n, s) => n + s.answers.reduce((m, a) => m + a.a.length, 0), 0);
    expect(total).toBeLessThanOrEqual(APPLICATION_LIMITS.text);
    expect(many!.sections.length).toBeLessThanOrEqual(APPLICATION_LIMITS.sections);
  });
});

describe("newInquiry keeps a resident's application", () => {
  const application = { version: 1 as const, sections: [{ title: "About You", answers: [{ q: "Skills", a: "Cooking" }] }] };

  it("saves it on a room message, and only there", () => {
    expect(newInquiry(f({ application }), { id: "w5", now: "t" }).application).toEqual(application);
    expect(newInquiry(f({ kind: "landlord", application }), { id: "w6", now: "t" }).application).toBeUndefined();
    expect(newInquiry(f({}), { id: "w7", now: "t" }).application).toBeUndefined();
  });

  it("comes through readInput from a post", () => {
    expect(readInput({ application }).application).toEqual(application);
  });
});

describe("the caseworker referral form's move-in date and weekly list", () => {
  /** What the website's referral form posts now. */
  const referral = {
    org: "Gaston County DSS", orgType: "", title: "", first: "Marcus", last: "", clientPhone: "(704) 555-0199", staying: [],
    room: "No preference", when: "", area: "", funding: ["VA Benefits"], income: 0, notes: "Ready to move this month.",
    moveInDate: "2026-12-15", weeklyList: true,
  };
  const post = (x: Record<string, unknown> = {}) => ({
    orgId: "sunrise", kind: "caseworker", name: "Pat Green", email: "pat@dss.test", phone: "(704) 555-0102", moveIn: "", city: "",
    message: referral.notes, referral, textOk: false, website: "", elapsed: 9000, ...x,
  });

  it("readReferral keeps the move-in date and a ticked weekly list", () => {
    expect(readReferral(referral)).toMatchObject({
      first: "Marcus", last: "", room: "No preference", when: "", area: "", funding: ["VA Benefits"], income: 0,
      notes: "Ready to move this month.", moveInDate: "2026-12-15", weeklyList: true,
    });
  });

  it("readReferral leaves both out for an older referral, so it saves exactly as before", () => {
    const old = readReferral({ first: "Ana", when: "Within 7 days", room: "Shared room" })!;
    expect(old.when).toBe("Within 7 days");
    expect("moveInDate" in old).toBe(false);
    expect("weeklyList" in old).toBe(false);
    expect(readReferral({ ...referral, weeklyList: false })!.weeklyList).toBeUndefined();
  });

  it("readReferral drops a move-in date that isn't a real YYYY-MM-DD day, and a weekly list that isn't a real true", () => {
    for (const bad of ["2026-02-30", "2026-13-01", "2026-00-10", "12/15/2026", "2026-12-5", "2026-12-15T00:00:00Z", "", 20261215, null]) {
      expect(readReferral({ ...referral, moveInDate: bad })!.moveInDate).toBeUndefined();
    }
    expect(readReferral({ ...referral, weeklyList: "true" })!.weeklyList).toBeUndefined();
    expect(okDay("2028-02-29")).toBe("2028-02-29");
    expect(okDay("2027-02-29")).toBe("");
  });

  it("the whole post passes the checks, fits the 8,000-byte limit, and keeps the referral on the message", () => {
    const body = post();
    expect(new TextEncoder().encode(JSON.stringify(body)).length).toBeLessThan(8000);
    const long = post({ message: "x".repeat(LIMITS.message), referral: { ...referral, notes: "y".repeat(LIMITS.message) } });
    expect(new TextEncoder().encode(JSON.stringify(long)).length).toBeLessThan(8000);
    const input = readInput(body);
    expect(formProblem(input)).toBeNull();
    const d = newInquiry(input, { id: "w9", now: "2026-11-30T15:00:00.000Z" });
    expect(d).toMatchObject({ kind: "caseworker", name: "Pat Green", email: "pat@dss.test", moveIn: "", city: "", textOk: false });
    expect(d.referral).toMatchObject({ first: "Marcus", moveInDate: "2026-12-15", weeklyList: true, funding: ["VA Benefits"] });
    // Firestore refuses undefined fields: nothing on the saved referral is undefined.
    expect(Object.values(d.referral!).every((v) => v !== undefined)).toBe(true);
  });
});
