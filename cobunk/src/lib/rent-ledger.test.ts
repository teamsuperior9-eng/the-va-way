import { describe, expect, it } from "vitest";
import { deflateRawSync } from "node:zlib";
import { seed } from "./seed";
import { rentRows } from "./money";
import { readXlsx, serialDate } from "./xlsx";
import { allocate, importLedger, methodFrom, planLedger, readLedger, type LedgerTenant } from "./rent-ledger";

const NOW = "2026-11-30T15:00:00.000Z";
const TODAY = "2026-11-30";

// ---------- a small .xlsx built here, laid out like the Rent Ledger template ----------

const enc = new TextEncoder();
const u16 = (n: number) => [n & 255, (n >> 8) & 255];
const u32 = (n: number) => [n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >>> 24) & 255];

/** A zip of these files: the first stored, the rest deflated, like Excel and Google Sheets write them. */
function zip(files: [string, string][]): Uint8Array {
  const parts: number[] = [];
  const central: number[] = [];
  files.forEach(([name, text], i) => {
    const raw = enc.encode(text);
    const data = i === 0 ? raw : new Uint8Array(deflateRawSync(raw));
    const n = enc.encode(name);
    const offset = parts.length;
    parts.push(...u32(0x04034b50), ...u16(20), ...u16(0), ...u16(i === 0 ? 0 : 8), ...u32(0), ...u32(0), ...u32(data.length), ...u32(raw.length), ...u16(n.length), ...u16(0), ...n, ...data);
    central.push(...u32(0x02014b50), ...u16(20), ...u16(20), ...u16(0), ...u16(i === 0 ? 0 : 8), ...u32(0), ...u32(0), ...u32(data.length), ...u32(raw.length), ...u16(n.length), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(offset), ...n);
  });
  const at = parts.length;
  return new Uint8Array([...parts, ...central, ...u32(0x06054b50), ...u16(0), ...u16(0), ...u16(files.length), ...u16(files.length), ...u32(central.length), ...u32(at), ...u16(0)]);
}

const serial = (day: string) => Math.round((Date.parse(`${day}T00:00:00Z`) - Date.UTC(1899, 11, 30)) / 86400000);
type Row = (string | number | null)[];
/** A tab from rows starting at column B, row 1. Text goes in as shared strings. */
function sheetXml(rows: Row[], shared: string[]): string {
  const cells = rows.map((r, i) => `<row r="${i + 1}">${r.map((v, j) => {
    if (v === null) return "";
    const ref = `${String.fromCharCode(66 + j)}${i + 1}`;
    if (typeof v === "number") return `<c r="${ref}"><v>${v}</v></c>`;
    if (v.startsWith("=")) return `<c r="${ref}" t="str"><f>${v.slice(1)}</f><v>0</v></c>`;
    if (!shared.includes(v)) shared.push(v);
    return `<c r="${ref}" t="s"><v>${shared.indexOf(v)}</v></c>`;
  }).join("")}</row>`).join("");
  return `<worksheet><sheetData>${cells}</sheetData></worksheet>`;
}
function workbook(tabs: [string, Row[]][]): Uint8Array {
  const shared: string[] = [];
  const sheets = tabs.map(([, rows]) => sheetXml(rows, shared));
  const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  return zip([
    ["[Content_Types].xml", "<Types/>"],
    ["xl/workbook.xml", `<workbook><sheets>${tabs.map(([name], i) => `<sheet name="${esc(name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`],
    ["xl/_rels/workbook.xml.rels", `<Relationships>${tabs.map((_, i) => `<Relationship Id="rId${i + 1}" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}</Relationships>`],
    ["xl/sharedStrings.xml", `<sst>${shared.map((t) => `<si><t>${esc(t)}</t></si>`).join("")}</sst>`],
    ...sheets.map((x, i): [string, string] => [`xl/worksheets/sheet${i + 1}.xml`, x]),
  ]);
}

const tenantTab = (name: string, address: string, rent: number, start: string | null, fee: number | null, pays: [string, number, string][]): Row[] => [
  [`${name}  —  Rent Ledger`],
  [],
  ["Tenant Name", name],
  ["Property Address", address],
  ["Monthly Rent", rent],
  ["Lease Start Date", start ? serial(start) : null],
  ["Lease End Date"],
  ["Security Deposit", 300],
  ...(fee === null ? [] : [["Non-Refundable Admin Fee", fee]]),
  [],
  ["Total Rent", "Total Received", "Balance Owed"],
  ["=C5*12", "=SUM(D16:D35)", "=B12-C12"],
  [],
  ["#", "Payment Date", "Amount Received", "Notes"],
  [],
  ...pays.map(([on, amount, note], i): Row => [i + 1, serial(on), amount, note]),
  [pays.length + 1],
];

const BOOK = (address: string) => workbook([
  ["INSTRUCTIONS", [["Rent Ledger — Instructions"], ["Tenant Name        — full legal name", "LeRoy Robinson"]]],
  ["Rent Dashboard", [["Veteran #", "Veteran ", "Property Address"], [1, "Someone Else", address]]],
  ["Tenant 1", tenantTab("Edgar White", address, 600, "2026-06-01", 150, [
    ["2026-06-01", 750, "Rent + Admin Fee"],
    ["2026-07-01", 600, "Rent"],
    ["2026-08-01", 550, "Rent / Ck Short"],
    ["2026-09-01", 600, "Rent"],
    ["2026-12-04", 600, "Rent"],
  ])],
  ["Tenant 2", tenantTab("Dwayne Pearson", address, 650, null, null, [["2026-10-03", 650, "Zelle"], ["2026-11-02", 650, "Cash"]])],
  ["Tenant 3", tenantTab("", "", 0, null, null, [])],
]);

describe("reading a workbook", () => {
  it("finds every tab's cells, text and numbers, stored or compressed", async () => {
    const sheets = await readXlsx(BOOK("418 Pine St"));
    expect(sheets.map((s) => s.name)).toEqual(["INSTRUCTIONS", "Rent Dashboard", "Tenant 1", "Tenant 2", "Tenant 3"]);
    expect(sheets[2].cells.B3).toBe("Tenant Name");
    expect(sheets[2].cells.C5).toBe(600);
    expect(serialDate(sheets[2].cells.C6 as number)).toBe("2026-06-01");
    await expect(readXlsx(new TextEncoder().encode("name,amount\n"))).rejects.toThrow(/Excel/);
  });
});

describe("the Rent Ledger", () => {
  it("is one tenant per tab with a name, skipping the instructions and the dashboard", async () => {
    const tenants = readLedger(await readXlsx(BOOK("418 Pine St")));
    expect(tenants.map((t) => t.name)).toEqual(["Edgar White", "Dwayne Pearson"]);
    expect(tenants[0]).toMatchObject({ sheet: "Tenant 1", address: "418 Pine St", rent: 600, start: "2026-06-01", deposit: 300, fee: { label: "Admin fee", amount: 150 } });
    expect(tenants[0].payments[2]).toEqual({ on: "2026-08-01", amount: 550, note: "Rent / Ck Short" });
    expect(tenants[1].fee).toBeUndefined();
  });

  it("knows how each payment came in from its note", () => {
    expect(methodFrom("Rent / Ck Short")).toBe("check");
    expect(methodFrom("Ck from Workforce")).toBe("check");
    expect(methodFrom("Zelle")).toBe("zelle");
    expect(methodFrom("Rent")).toBe("other");
  });

  it("pays each month first, then what's still owed, so a short month stays short until it's caught up", () => {
    const owed = [{ due: "2026-06-01", amount: 600 }, { due: "2026-06-01", amount: 150, charge: "movein-1" }, { due: "2026-07-01", amount: 600 }, { due: "2026-08-01", amount: 600 }];
    expect(allocate(owed, [{ on: "2026-06-01", amount: 750 }, { on: "2026-07-01", amount: 500 }, { on: "2026-08-02", amount: 700 }])).toEqual([
      { payment: 0, due: "2026-06-01", amount: 600 },
      { payment: 0, due: "2026-06-01", amount: 150, charge: "movein-1" },
      { payment: 1, due: "2026-07-01", amount: 500 },
      { payment: 2, due: "2026-08-01", amount: 600 },
      { payment: 2, due: "2026-07-01", amount: 100 },
    ]);
  });
});

describe("importing it", () => {
  const plan = async () => {
    const s = seed();
    const pine = s.houses.find((h) => h.id === "pine")!;
    const tenants: LedgerTenant[] = readLedger(await readXlsx(BOOK(pine.address)));
    return { s, pine, tenants, rows: planLedger(s, tenants, {}, TODAY) };
  };

  it("matches the house by address, and says what it leaves out and why", async () => {
    const { s, pine, tenants, rows } = await plan();
    expect(rows.map((r) => r.houseId)).toEqual([pine.id, pine.id]);
    expect(rows[0].payments.length).toBe(4);
    expect(rows[0].notes.join(" ")).toMatch(/1 payment is dated after today/);
    expect(rows[1]).toMatchObject({ startOn: "2026-10-03", dueDay: 3 });
    expect(rows[1].notes.join(" ")).toMatch(/No start date/);
    expect(planLedger(s, tenants, { "Tenant 2": { skip: true } }, TODAY)[1].skip).toBeTruthy();
    const lost = planLedger({ ...s, houses: s.houses.filter((h) => h.id !== "pine") }, tenants, {}, TODAY);
    expect(lost[0].skip).toMatch(/Pick one/);
  });

  it("adds each member with monthly rent, the admin fee, the deposit and every payment", async () => {
    const { s, rows } = await plan();
    const res = importLedger(s, rows, NOW);
    expect(res).toMatchObject({ members: 2, payments: 6 });
    const edgar = res.state.people.find((p) => p.name === "Edgar White")!;
    expect(edgar.roles).toContain("member");
    const a = res.state.accounts.find((x) => x.personId === edgar.id)!;
    expect(a).toMatchObject({ plan: "monthly", amount: 600, dueDay: 1, startOn: "2026-06-01", payer: "member", charges: [expect.objectContaining({ label: "Admin fee", amount: 150 })] });
    expect(res.state.deposits.find((d) => d.personId === edgar.id)).toMatchObject({ amount: 300, status: "held", heldOn: "2026-06-01" });
    const rent = rentRows(res.state, "2026-06-01", "2026-11-30", TODAY).filter((r) => r.person?.id === edgar.id);
    expect(rent.filter((r) => r.charge).map((r) => r.status)).toEqual(["paid"]);
    expect(rent.find((r) => r.due === "2026-08-01" && !r.charge)).toMatchObject({ paid: 550, status: "late" });
    expect(rent.find((r) => r.due === "2026-10-01")).toMatchObject({ paid: 0, status: "late" });
    expect(res.state.payments.filter((p) => p.personId === edgar.id).every((p) => p.label?.startsWith("From the rent ledger"))).toBe(true);
    // Importing the same ledger again adds nobody twice.
    const again = importLedger(res.state, planLedger(res.state, readLedger(await readXlsx(BOOK(s.houses.find((h) => h.id === "pine")!.address))), {}, TODAY), NOW);
    expect(again.members).toBe(0);
    expect(again.state.accounts.length).toBe(res.state.accounts.length);
  });
});
