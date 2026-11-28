import { describe, expect, it } from "vitest";
import { svixSignature, verifySvix } from "./svix";

// Svix's own example, from https://docs.svix.com/receiving/verifying-payloads/how-manual
const SECRET = "whsec_plJ3nmyCDGBKInavdOK15jsl";
const BODY = '{"event_type":"ping","data":{"success":true}}';
const ID = "msg_loFOjxBNrRLzqYUf";
const TS = "1731705121";
const SIG = "v1,rAvfW3dJ/X/qxhsaXPOyyCGmRKsaKWcsNccKXlIktD0=";
const at = Number(TS);

describe("verifySvix", () => {
  it("matches Svix's documented example signature", () => {
    expect(`v1,${svixSignature(SECRET, ID, TS, BODY)}`).toBe(SIG);
    expect(verifySvix(BODY, { id: ID, timestamp: TS, signature: SIG }, SECRET, at)).toBe(true);
    expect(verifySvix(Buffer.from(BODY), { id: ID, timestamp: TS, signature: SIG }, SECRET, at + 60)).toBe(true);
  });

  it("takes any one of several signatures, and only v1", () => {
    expect(verifySvix(BODY, { id: ID, timestamp: TS, signature: `v1,bm9wZQ== ${SIG}` }, SECRET, at)).toBe(true);
    expect(verifySvix(BODY, { id: ID, timestamp: TS, signature: SIG.replace("v1,", "v2,") }, SECRET, at)).toBe(false);
  });

  it("refuses a changed body, id, secret or signature", () => {
    expect(verifySvix(BODY.replace("true", "false"), { id: ID, timestamp: TS, signature: SIG }, SECRET, at)).toBe(false);
    expect(verifySvix(BODY, { id: "msg_other", timestamp: TS, signature: SIG }, SECRET, at)).toBe(false);
    expect(verifySvix(BODY, { id: ID, timestamp: TS, signature: SIG }, "whsec_c29tZXRoaW5nIGVsc2U=", at)).toBe(false);
    expect(verifySvix(BODY, { id: ID, timestamp: TS, signature: "v1,AAAA" }, SECRET, at)).toBe(false);
    expect(verifySvix(BODY, { id: ID, timestamp: TS, signature: "" }, SECRET, at)).toBe(false);
    expect(verifySvix(BODY, { id: ID, timestamp: TS, signature: SIG }, "", at)).toBe(false);
    expect(verifySvix("", { id: ID, timestamp: TS, signature: SIG }, SECRET, at)).toBe(false);
  });

  it("refuses a timestamp more than five minutes from now (a replay)", () => {
    expect(verifySvix(BODY, { id: ID, timestamp: TS, signature: SIG }, SECRET, at + 301)).toBe(false);
    expect(verifySvix(BODY, { id: ID, timestamp: TS, signature: SIG }, SECRET, at - 301)).toBe(false);
    expect(verifySvix(BODY, { id: ID, timestamp: "17317x5121", signature: SIG }, SECRET, at)).toBe(false);
  });
});
