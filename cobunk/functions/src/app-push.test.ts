import { describe, expect, it } from "vitest";
import { deviceId, fcmMessage, memberPush, newAppMessages, readDevice } from "./app-push";
import { checkoutParams } from "./stripe";

describe("member app notifications", () => {
  it("checks the token and phone type from the app", () => {
    expect(readDevice({ token: "x", platform: "ios" })).toMatch(/isn't valid/);
    expect(readDevice({ token: "a".repeat(40), platform: "web" })).toMatch(/kind of phone/);
    expect(readDevice({ token: ` ${"a:b_c-".repeat(5)} `, platform: "android" })).toEqual({ token: "a:b_c-".repeat(5), platform: "android" });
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
