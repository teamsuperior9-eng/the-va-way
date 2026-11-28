// Texting rules with no server dependencies, shared by the functions (twilio.ts, outreach.ts) and
// the app (the contact panel runs the same checks in sample mode and to explain a disabled button).
// The server is what decides: these run again in sendText and startCall before anything is sent.
//
//   - no text to a number that texted STOP (or was marked opted out), until it texts START
//   - the first text to a number names the company and says "Reply STOP to opt out"
//   - texts and calls only 8am-9pm where the recipient is, judged conservatively
//   - a daily cap on texts and calls per company

export const TWILIO_API = "https://api.twilio.com/2010-04-01";

/** Texts one company can send in a day (UTC), however many people are on the team. */
export const TEXT_DAY_LIMIT = 50;
/** Calls one company can start through CoBunk in a day. */
export const CALL_DAY_LIMIT = 100;
/** A text body as sent, after the first-text line is added. About three SMS segments. */
export const TEXT_MAX = 480;
/** Local hours texts and calls may go out, in the recipient's time zone: 8:00 up to 21:00. */
export const QUIET = { from: 8, to: 21 } as const;

// ---------- phone numbers ----------

/** A phone number as +15551234567, or null. US numbers may be written any usual way. */
export function toE164(phone: string | undefined | null): string | null {
  if (!phone) return null;
  const raw = String(phone).trim();
  const digits = raw.replace(/\D/g, "");
  if (raw.startsWith("+")) return digits.length >= 8 && digits.length <= 15 ? `+${digits}` : null;
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith("1")) return `+${digits}`;
  return null;
}

/** "(555) 019-4410" for +15550194410; other countries stay as they are. */
export function prettyPhone(e164: string) {
  const m = /^\+1(\d{3})(\d{3})(\d{4})$/.exec(e164);
  return m ? `(${m[1]}) ${m[2]}-${m[3]}` : e164;
}

/** Same number? Compares the digits, ignoring a leading US 1. */
export function samePhone(a: string | undefined, b: string | undefined) {
  const x = toE164(a);
  const y = toE164(b);
  return !!x && x === y;
}

export const okSid = (prefix: "AC" | "SK" | "PN" | "CA" | "SM", s: unknown): s is string => typeof s === "string" && new RegExp(`^${prefix}[0-9a-fA-F]{32}$`).test(s);

// ---------- opt-out keywords ----------

/** Twilio's standard keywords, and a few more. Matched on the whole message, any case. */
export const STOP_WORDS = ["STOP", "STOPALL", "UNSUBSCRIBE", "CANCEL", "END", "QUIT", "OPTOUT", "REVOKE"] as const;
export const START_WORDS = ["START", "UNSTOP", "YES"] as const;
export const HELP_WORDS = ["HELP", "INFO"] as const;

export type Keyword = "stop" | "start" | "help";

/**
 * What a reply asks for. A message that is just a keyword counts (like Twilio's own handling).
 * To be safe, a message that starts with "stop" or "unsubscribe" ("Stop texting me") is an
 * opt-out too: wrongly stopping is harmless, wrongly texting again is not.
 */
export function keywordOf(body: string | undefined): Keyword | null {
  const text = String(body ?? "").trim();
  const word = text.toUpperCase().replace(/[^A-Z ]/g, "").replace(/\s+/g, " ").trim();
  const one = word.replace(/ /g, "");
  if ((STOP_WORDS as readonly string[]).includes(one) || one === "STOPALL") return "stop";
  if (/^(stop|unsubscribe|stopall)\b/i.test(text)) return "stop";
  if ((START_WORDS as readonly string[]).includes(one)) return "start";
  if ((HELP_WORDS as readonly string[]).includes(one)) return "help";
  return null;
}

// ---------- the first text ----------

export const STOP_LINE = "Reply STOP to opt out.";

/**
 * The text as it goes out. The first one to a number must name the company and say how to stop:
 * the company's name is put in front if it's missing, and the STOP line added at the end.
 */
export function finalText(body: string, orgName: string, first: boolean): string {
  let t = body.replace(/\r\n?/g, "\n").trim();
  if (!first) return t;
  const name = orgName.trim() || "Our company";
  if (!t.toLowerCase().includes(name.toLowerCase())) t = `${name}: ${t}`;
  if (!/reply\s+stop/i.test(t)) t = `${t}\n${STOP_LINE}`;
  return t;
}

/** Why this text can't go, or null. Checked again on the server after finalText. */
export function textProblem(body: string): string | null {
  if (!body.trim()) return "Write the text first.";
  if (body.length > TEXT_MAX) return `Keep the text under ${TEXT_MAX} characters.`;
  return null;
}

/** The day's count after one more, or null at the limit. Same shape as the email counter. */
export function nextDayCount(saved: { day?: string; count?: number } | undefined, today: string, limit: number): number | null {
  const n = saved?.day === today ? saved.count ?? 0 : 0;
  return n >= limit ? null : n + 1;
}

// ---------- quiet hours ----------

const ET = "America/New_York", CT = "America/Chicago", MT = "America/Denver", AZ = "America/Phoenix", PT = "America/Los_Angeles";
const AKT = "America/Anchorage", HAT = "America/Adak", HT = "Pacific/Honolulu", AT = "America/Puerto_Rico";

/** Every zone a state reaches into. States split between zones list each one, to be safe. */
export const STATE_ZONES: Record<string, string[]> = {
  AL: [CT], AK: [AKT, HAT], AZ: [AZ, MT], AR: [CT], CA: [PT], CO: [MT], CT: [ET], DE: [ET], DC: [ET], FL: [ET, CT],
  GA: [ET], HI: [HT], ID: [MT, PT], IL: [CT], IN: [ET, CT], IA: [CT], KS: [CT, MT], KY: [ET, CT], LA: [CT], ME: [ET],
  MD: [ET], MA: [ET], MI: [ET, CT], MN: [CT], MS: [CT], MO: [CT], MT: [MT], NE: [CT, MT], NV: [PT, MT], NH: [ET],
  NJ: [ET], NM: [MT], NY: [ET], NC: [ET], ND: [CT, MT], OH: [ET], OK: [CT], OR: [PT, MT], PA: [ET], RI: [ET],
  SC: [ET], SD: [CT, MT], TN: [CT, ET], TX: [CT, MT], UT: [MT], VT: [ET], VA: [ET], WA: [PT], WV: [ET], WI: [CT], WY: [MT],
  PR: [AT], VI: [AT], GU: ["Pacific/Guam"], MP: ["Pacific/Guam"], AS: ["Pacific/Pago_Pago"],
};

/** Used when neither the house's state nor the area code says where someone is. */
export const ALL_US_ZONES = [ET, CT, MT, AZ, PT, AKT, HT];

/** US area codes by state (overlays included). A number keeps its area code when people move, so it's only a guess. */
const AREA_CODES: Record<string, string> = {
  AL: "205 251 256 334 483 659 938", AK: "907", AZ: "480 520 602 623 928", AR: "327 479 501 870",
  CA: "209 213 279 310 323 341 350 369 408 415 424 442 510 530 559 562 619 626 628 650 657 661 669 707 714 747 760 805 818 820 831 837 858 909 916 925 949 951",
  CO: "303 719 720 748 970 983", CT: "203 475 860 959", DE: "302", DC: "202 771",
  FL: "239 305 321 324 352 386 407 448 561 645 656 689 727 728 754 772 786 813 850 863 904 941 954",
  GA: "229 404 470 478 678 706 762 770 912 943", HI: "808", ID: "208 986",
  IL: "217 224 309 312 331 447 464 618 630 708 730 773 779 815 847 861 872", IN: "219 260 317 463 574 765 812 930",
  IA: "319 515 563 641 712", KS: "316 620 785 913", KY: "270 364 502 606 859", LA: "225 318 337 504 985", ME: "207",
  MD: "227 240 301 410 443 667", MA: "339 351 413 508 617 774 781 857 978", MI: "231 248 269 313 517 586 616 679 734 810 906 947 989",
  MN: "218 320 507 612 651 763 924 952", MS: "228 601 662 769", MO: "235 314 417 557 573 636 660 816 975", MT: "406",
  NE: "308 402 531", NV: "702 725 775", NH: "603", NJ: "201 551 609 640 732 848 856 862 908 973", NM: "505 575",
  NY: "212 315 329 332 347 363 516 518 585 607 624 631 646 680 716 718 838 845 914 917 929 934",
  NC: "252 336 472 704 743 828 910 919 980 984", ND: "701", OH: "216 220 234 283 326 330 380 419 436 440 513 567 614 740 937",
  OK: "405 539 572 580 918", OR: "458 503 541 971", PA: "215 223 267 272 412 445 484 570 582 610 717 724 814 835 878",
  RI: "401", SC: "803 821 839 843 854 864", SD: "605", TN: "423 615 629 731 865 901 931",
  TX: "210 214 254 281 325 346 361 409 430 432 469 512 682 713 726 737 806 817 830 832 903 915 936 940 945 956 972 979",
  UT: "385 435 801", VT: "802", VA: "276 434 540 571 686 703 757 804 826 948", WA: "206 253 360 425 509 564", WV: "304 681",
  WI: "262 274 353 414 534 608 715 920", WY: "307", PR: "787 939", VI: "340", GU: "671", MP: "670", AS: "684",
};
const AREA_STATE = new Map<string, string>(Object.entries(AREA_CODES).flatMap(([st, codes]) => codes.split(" ").map((c) => [c, st] as [string, string])));

/** The state a US number's area code belongs to, or null (toll-free, unknown or not a US number). */
export function areaState(e164: string | null): string | null {
  const m = /^\+1(\d{3})\d{7}$/.exec(e164 ?? "");
  return m ? AREA_STATE.get(m[1]) ?? null : null;
}

/**
 * The time zones someone might be in: the house's state and the area code's, together, since an
 * owner may live far from the house. With neither, every US zone, so a text only goes when it's
 * 8am-9pm from Hawaii to the East Coast.
 */
export function zonesFor(where: { state?: string | null | (string | null | undefined)[]; phone?: string | null }): { zones: string[]; guessed: "both" | "state" | "area" | "none" } {
  const states = (Array.isArray(where.state) ? where.state : [where.state]).map((s) => String(s ?? "").trim().toUpperCase());
  const byState = states.flatMap((st) => STATE_ZONES[st] ?? []);
  const area = areaState(toE164(where.phone));
  const byArea = area ? STATE_ZONES[area] ?? [] : [];
  const zones = [...new Set([...byState, ...byArea])];
  if (!zones.length) return { zones: ALL_US_ZONES, guessed: "none" };
  return { zones, guessed: byState.length && byArea.length ? "both" : byState.length ? "state" : "area" };
}

/** The two-letter state in a US mailing address ("…, Riverside, CA 92501"), or null. */
export function stateOfAddress(address: string | undefined | null): string | null {
  const m = /\b([A-Z]{2})\s+\d{5}(?:-\d{4})?\b/.exec(String(address ?? ""));
  return m && STATE_ZONES[m[1]] ? m[1] : null;
}

/** Minutes after local midnight in a zone. */
export function localMinutes(zone: string, at: Date): number {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: zone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(at);
  const h = Number(parts.find((p) => p.type === "hour")?.value ?? 0);
  const m = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
  return (h % 24) * 60 + m;
}

export const ZONE_NAME: Record<string, string> = {
  [ET]: "Eastern", [CT]: "Central", [MT]: "Mountain", [AZ]: "Arizona", [PT]: "Pacific", [AKT]: "Alaska", [HAT]: "Aleutian", [HT]: "Hawaii",
  [AT]: "Atlantic", "Pacific/Guam": "Guam", "Pacific/Pago_Pago": "Samoa",
};

const inWindow = (mins: number) => mins >= QUIET.from * 60 && mins < QUIET.to * 60;

export type QuietCheck = { ok: true } | { ok: false; zone: string; localTime: string; opensAt: string | null };

/** Whether it's 8am-9pm in every zone, and if not, when it next is (as an ISO time). */
export function quietCheck(at: Date, zones: string[]): QuietCheck {
  const closed = zones.find((z) => !inWindow(localMinutes(z, at)));
  if (!closed) return { ok: true };
  const t = new Intl.DateTimeFormat("en-US", { timeZone: closed, hour: "numeric", minute: "2-digit" }).format(at);
  let opensAt: string | null = null;
  const start = Math.ceil(at.getTime() / 900_000) * 900_000;
  for (let i = 0; i <= 96; i++) {
    const d = new Date(start + i * 900_000);
    if (zones.every((z) => inWindow(localMinutes(z, d)))) { opensAt = d.toISOString(); break; }
  }
  return { ok: false, zone: closed, localTime: t, opensAt };
}

/** The quiet-hours message, in words. `yourZone` is the team member's own zone, for "from 6:00 AM your time". */
export function quietMessage(q: QuietCheck, yourZone?: string): string | null {
  if (q.ok) return null;
  const where = ZONE_NAME[q.zone] ?? q.zone;
  const when = q.opensAt ? new Intl.DateTimeFormat("en-US", { timeZone: yourZone, weekday: "short", hour: "numeric", minute: "2-digit" }).format(new Date(q.opensAt)) : null;
  return `It's ${q.localTime} ${where} time where they may be. Texts and calls go out 8am to 9pm their time${when ? `, so try again from ${when} your time` : ""}.`;
}
