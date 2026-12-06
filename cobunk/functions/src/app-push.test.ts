import { describe, expect, it } from "vitest";
import { deviceApp, deviceId, fcmMessage, memberPush, newAppMessages, newBedAlerts, partnerPush, readDevice } from "./app-push";
import { checkoutParams } from "./stripe";

describe("member app notifications", () => {
  it("checks the token and phone type from the app", () => {
    expect(readDevice({ token: "x", platform: "ios" })).toMatch(/isn't valid/);
    expect(readDevice({ token: "a".repeat(40), platform: "web" })).toMatch(/kind of phone/);
    expect(readDevice({ token: ` ${"a:b_c-".repeat(5)} `, platform: "android" })).toEqual({ token: "a:b_c-".repeat(5), platform: "android", app: "member" });
    expect(readDevice({ token: "a".repeat(40), platform: "ios", app: "partner" })).toMatchObject({ app: "partner" });
    expect(readDevice({ token: "a".repeat(40), platform: "ios", app: "team" })).toMatch(/Which app/);
  });

  it("treats phones saved before the partner app as member app phones", () => {
    expect(deviceApp({})).toBe("member");
    expect(deviceApp({ app: "member" })).toBe("member");
    expect(deviceApp({ app: "partner" })).toBe("partner");
  });

  it("keeps one record per phone, whatever the token's spacing", () => {
    expect(deviceId("abc")).toBe(deviceId("abc"));
    expect(deviceId("abc")).not.toBe(deviceId("abd"));
    expect(deviceId("abc")).toMatch(/^[0-9a-f]{64}$/);
  });

  it("sends a house message to Home and a rent reminder to Rent", () => {
    expect(memberPush("Sunrise Co-Living", { subject: "House meeting Sunday", text: "Hi all" })).toEqual({ title: "Message from Sunrise Co-Living", body: "House meeting Sunday", url: "/my/messages", channel: "messages" });
    expect(memberPush("Sunrise", { subject: "Rent is due Friday", text: "Hi" })).toMatchObject({ title: "Rent · Sunrise", url: "/my/rent", channel: "rent" });
    expect(memberPush("Sunrise", { text: "Your rent of $700 is due on the 1st." })).toMatchObject({ url: "/my/rent", body: "Your rent of $700 is due on the 1st." });
    expect(memberPush("Sunrise", { text: "Reminder", template: "rent_reminder" }).channel).toBe("rent");
    expect(memberPush("", { text: "x".repeat(300) }).body).toHaveLength(158);
    expect(memberPush("", { text: "  " })).toMatchObject({ title: "Message from Your house", body: "You have a new message." });
  });

  it("builds the FCM message with the Android channel and the screen to open", () => {
    const m = fcmMessage("tok", { title: "T", body: "B", url: "/my/rent", channel: "rent" });
    expect(m).toMatchObject({ token: "tok", notification: { title: "T", body: "B" }, data: { url: "/my/rent" }, android: { priority: "high", notification: { channelId: "rent" } } });
  });
});

describe("the member app's Messages", () => {
  const old = { id: "m1", dir: "out", channel: "app", at: "2026-11-01", body: "Hi" };
  it("tells the member about new answers from the house in the app only", () => {
    const after = { messages: [old, { id: "m2", dir: "in", channel: "app", body: "Thanks" }, { id: "m3", dir: "out", channel: "email", body: "Emailed" }, { id: "m4", dir: "out", channel: "app", body: "Fixed tomorrow", subject: "Repair" }] };
    expect(newAppMessages({ messages: [old] }, after)).toEqual([{ body: "Fixed tomorrow", subject: "Repair" }]);
  });
  it("stays quiet when the page is first written or deleted", () => {
    expect(newAppMessages(undefined, { messages: [old] })).toEqual([]);
    expect(newAppMessages({ messages: [old] }, undefined)).toEqual([]);
    expect(newAppMessages({ messages: [old] }, { messages: [old] })).toEqual([]);
  });
});

describe("rent paid from the app", () => {
  const base = { orgName: "Sunrise", houseAddress: "1 Main St", parts: [{ due: "2026-12-01", amount: 700 }], partsText: "2026-12-01:700", meta: { orgId: "o", personId: "p", accountId: "a" }, returnTo: "https://app.cobunk.com" };
  it("ends on Rent on the website", () => {
    expect(checkoutParams(base).success_url).toBe("https://app.cobunk.com/my/rent?paid={CHECKOUT_SESSION_ID}");
  });
  it("ends on /back-to-app in the app, which hands the member back", () => {
    const p = checkoutParams({ ...base, app: true });
    expect(p.success_url).toBe("https://app.cobunk.com/back-to-app?to=%2Fmy%2Frent&paid={CHECKOUT_SESSION_ID}");
    expect(p.cancel_url).toBe("https://app.cobunk.com/back-to-app?to=%2Fmy%2Frent&paid=cancelled");
  });
});

describe("partner app notifications", () => {
  it("finds bed alerts that are new on the page", () => {
    const a1 = { title: "Bed open on Oak St", at: "2026-12-01T10:00:00Z" };
    const a2 = { title: "Bed open on Elm St", body: "From Dec 9", at: "2026-12-02T10:00:00Z" };
    expect(newBedAlerts(undefined, { bedAlerts: [a1] })).toEqual([]);
    expect(newBedAlerts({ bedAlerts: [a1] }, { bedAlerts: [a1] })).toEqual([]);
    expect(newBedAlerts({ bedAlerts: [a1] }, { bedAlerts: [a1, a2] })).toEqual([{ title: "Bed open on Elm St", body: "From Dec 9" }]);
    expect(newBedAlerts({}, { bedAlerts: [{ title: " ", at: "x" }] })).toEqual([]);
  });

  it("opens Messages for a message and Open beds for a bed alert", () => {
    expect(partnerPush("Sunrise", { kind: "message", text: "Can you send her ID?", count: 1 })).toEqual({ title: "Message from Sunrise", body: "Can you send her ID?", url: "/partner/messages", channel: "messages" });
    expect(partnerPush("Sunrise", { kind: "message", text: "Hi", count: 2 })).toMatchObject({ body: "2 new messages. Hi" });
    expect(partnerPush("", { kind: "beds", title: "Bed open on Elm St", body: "From Dec 9", count: 1 })).toEqual({ title: "Open beds · The house", body: "Bed open on Elm St. From Dec 9", url: "/partner/beds", channel: "beds" });
    expect(partnerPush("Sunrise", { kind: "message", text: "x".repeat(300), count: 1 }).body.length).toBe(158);
  });
});
