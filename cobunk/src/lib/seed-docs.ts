// Sample source documents for Documents, and one document signed with fields so the Completed
// tab and its audit trail have something to show.

import type { Doc } from "./types";
import type { DocField, DocSource, SignerRole } from "./esign-types";
import { FIELD_META } from "./esign-types";
import { INITIALS_X, INITIALS_Y, layoutFor, newField } from "./esign";
import { toPctX, toPctY } from "./doc-layout";

/** The sample documents, labelled "Sample" in Documents while in sample mode. */
export const SAMPLE_SOURCE_IDS = ["src-rules", "src-permission", "src-parking"];

const at = (day: string, time = "10:00") => new Date(`${day}T${time}:00`).toISOString();

const RULES_BODY = [
  "# House rules acknowledgment",
  "These are the house rules for everyone who lives in this home. They keep the house quiet, clean and safe, and they apply the same way to every member.",
  "1. Quiet hours are 10 PM to 7 AM on weeknights and 11 PM to 8 AM on weekends.",
  "2. Guests may stay until 10 PM. Overnight guests need a day's notice to the house manager, up to 2 nights a week.",
  "3. Clean up the kitchen right after you use it. Follow the chore chart posted in the kitchen.",
  "4. No smoking or vaping anywhere inside the house. Use the marked spot outside.",
  "5. Keep shared areas clear. Personal items go in your own room or your labeled shelf.",
  "6. Report repairs in the member app as soon as you notice them.",
  "7. Treat everyone in the house with respect. Harassment of any kind is not allowed.",
  "By signing below, you confirm you've read these rules and agree to follow them while you live here. The rules can change with 7 days' written notice.",
  "- I have a copy of these rules.",
].join("\n\n");

const PERMISSION_BODY = [
  "# Permission to rent by the room",
  "Property: __________",
  "The owner of the property named above gives the company permission to rent the home by the room to individual members under the company lease.",
  "The company stays responsible for the whole lease: the rent, the condition of the home and following local occupancy rules. Each member signs a membership agreement with the company, not with the owner.",
  "The company keeps liability insurance that names the owner as additional insured and sends a copy of the certificate each year.",
  "This permission lasts as long as the company lease, including renewals, unless both sides agree in writing to end it sooner.",
].join("\n\n");

const PARKING_BODY = [
  "# Vehicle and parking form",
  "Parking at the house is limited. Tell us about your vehicle so we can assign a spot and let the neighbors know whose cars are whose.",
  "Leave the vehicle lines empty if you don't have one.",
  "Member: __________",
  "Phone: __________",
  "Vehicle at the house: __________",
  "Make, model and color: __________",
  "License plate: __________",
].join("\n\n");

type Kind = "signature" | "name" | "date" | "title";
const SLOT_TYPE: Record<Kind, DocField["type"]> = { signature: "signature", name: "full_name", date: "date_signed", title: "text" };

/** Fields placed from the layout, as the editor would: on a signature block's lines, on a blank, or on a bullet. */
function placer(body: string, roles: SignerRole[]) {
  const l = layoutFor(body, roles);
  const blanks = l.pages.flatMap((pg, i) => pg.rules.filter((r) => r.kind === "blank").map((r) => ({ ...r, page: i + 1 })));
  const pct = (x: number, y: number, w: number, h: number) => ({ x: round(toPctX(x)), y: round(toPctY(y)), w: round(toPctX(w)), h: round(toPctY(h)) });
  return {
    slot(id: string, party: number, kind: Kind, extra: Partial<DocField> = {}): DocField {
      const sl = l.slots.find((x) => x.party === party && x.kind === kind)!;
      return { ...newField(id, SLOT_TYPE[kind], roles[party], sl.page, 0, 0), ...pct(sl.x, sl.y, sl.w, sl.h), ...extra };
    },
    blank(id: string, n: number, type: DocField["type"], role: SignerRole, extra: Partial<DocField> = {}): DocField {
      const b = blanks[n];
      const h = 14;
      return { ...newField(id, type, role, b.page, 0, 0), ...pct(b.x, b.y - h + 1, Math.min(b.w, 220), h), ...extra };
    },
    bullet(id: string, text: string, role: SignerRole, extra: Partial<DocField> = {}): DocField {
      const pi = l.pages.findIndex((pg) => pg.runs.some((r) => r.text.startsWith(text.split(" ")[0]) && pg.runs.some((q) => q.text === "•" && Math.abs(q.y - r.y) < 1)));
      const dot = l.pages[pi].runs.find((r) => r.text === "•" && l.pages[pi].runs.some((q) => q.text.startsWith(text.split(" ")[0]) && Math.abs(q.y - r.y) < 1))!;
      const m = FIELD_META.checkbox;
      return { ...newField(id, "checkbox", role, pi + 1, 0, 0), x: round(toPctX(dot.x - 1.5)), y: round(toPctY(dot.y - 9.5)), w: m.w, h: m.h, ...extra };
    },
  };
}
const round = (n: number) => Math.round(n * 100) / 100;

export function docSourcesSeed(orgId: string): DocSource[] {
  const made = at("2026-11-02");
  const rules = placer(RULES_BODY, ["member"]);
  const perm = placer(PERMISSION_BODY, ["landlord", "company"]);
  const park = placer(PARKING_BODY, ["member"]);
  return [
    {
      id: "src-rules", orgId, title: "House rules acknowledgment", category: "members", template: "rules", body: RULES_BODY,
      roles: ["member"], inOrder: true, extraPages: 0, createdAt: made, updatedAt: at("2026-11-18"),
      fields: [
        rules.bullet("fr-1", "I have a copy", "member", { label: "I have a copy of the rules", required: true }),
        rules.slot("fr-2", 0, "signature", { label: "Member signature" }),
        rules.slot("fr-3", 0, "date"),
        rules.slot("fr-4", 0, "name", { label: "Member name" }),
        { ...newField("fr-5", "initials", "member", 1, 0, 0), x: INITIALS_X, y: INITIALS_Y },
      ],
    },
    {
      id: "src-permission", orgId, title: "Permission to rent by the room", category: "landlords", template: "permission", body: PERMISSION_BODY,
      roles: ["landlord", "company"], inOrder: true, extraPages: 0, createdAt: made, updatedAt: made,
      fields: [
        perm.blank("fp-1", 0, "text", "landlord", { label: "Property address", binding: "house.address", prefill: "locked" }),
        perm.slot("fp-2", 0, "signature", { label: "Owner signature" }),
        perm.slot("fp-3", 0, "date"),
        perm.slot("fp-4", 0, "name", { label: "Owner name" }),
        perm.slot("fp-5", 1, "signature", { label: "Company signature" }),
        perm.slot("fp-6", 1, "date"),
        perm.slot("fp-7", 1, "name", { label: "Signed for the company by", binding: "company.signer" }),
        perm.slot("fp-8", 1, "title", { label: "Title", binding: "company.signerTitle" }),
      ],
    },
    {
      id: "src-parking", orgId, title: "Vehicle and parking form", category: "members", body: PARKING_BODY,
      roles: ["member"], inOrder: true, extraPages: 0, createdAt: made, updatedAt: made,
      fields: [
        park.blank("fk-1", 0, "full_name", "member", { label: "Member name" }),
        park.blank("fk-2", 1, "phone", "member", { label: "Phone", required: false }),
        park.blank("fk-3", 2, "dropdown", "member", { label: "Do you have a vehicle?", options: ["Yes", "No"] }),
        park.blank("fk-4", 3, "text", "member", { label: "Make, model and color", required: false }),
        park.blank("fk-5", 4, "text", "member", { label: "License plate", required: false }),
        park.slot("fk-6", 0, "signature", { label: "Member signature" }),
        park.slot("fk-7", 0, "date"),
      ],
    },
  ];
}

/** The rules acknowledgment, sent to a member and signed with a typed signature. */
export function signedRulesDoc(orgId: string, person: { id: string; name: string; email?: string }, houseId: string): Doc {
  const src = docSourcesSeed(orgId)[0];
  const token = "sampleRulesSignedLinkKey00000000";
  const signedAt = at("2026-11-20", "19:42");
  const initials = person.name.split(/\s+/).map((w) => w[0]).join("").toUpperCase();
  return {
    id: "doc-rules-signed", orgId, template: "rules", title: src.title, personId: person.id, houseId,
    status: "signed", sentOn: "2026-11-20", signedOn: "2026-11-20", body: src.body,
    hash: "dfbd1c0314c4be7942f84da7449583022b62764ab4cabd5f270ab71fd17d0273",
    createdAt: at("2026-11-20", "18:05"),
    esign: {
      sourceId: src.id, pages: 1, inOrder: true,
      fields: src.fields.map((x) => (x.id === "fr-4" ? { ...x, value: person.name } : x)),
      events: [{ at: at("2026-11-20", "18:05"), what: "Sent for signing" }],
      signers: [{
        id: "doc-rules-signed-s1", role: "member", personId: person.id, name: person.name, order: 1, token, status: "signed",
        ...(person.email ? { email: person.email } : {}),
        openedAt: at("2026-11-20", "19:31"), signedAt, signedName: person.name, method: "typed",
        values: { "fr-1": "yes", "fr-4": person.name, "fr-5": initials },
      }],
    },
  };
}
