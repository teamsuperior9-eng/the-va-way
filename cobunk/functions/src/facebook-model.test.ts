import { describe, expect, it } from "vitest";
import { SCOPES, backUrl, factsText, graphError, oauthUrl, permalinkOf, photoPathsOk, postProblems, readAiPost, readFacts, readPages, stateProblem } from "./facebook-model";

describe("connecting the Page", () => {
  it("asks Meta only for the Page permissions, with the one-time state", () => {
    const u = new URL(oauthUrl("123", "https://fn.example/facebookOAuth", "s".repeat(48)));
    expect(u.hostname).toBe("www.facebook.com");
    expect(u.searchParams.get("client_id")).toBe("123");
    expect(u.searchParams.get("redirect_uri")).toBe("https://fn.example/facebookOAuth");
    expect(u.searchParams.get("state")).toBe("s".repeat(48));
    expect(u.searchParams.get("scope")!.split(",")).toEqual([...SCOPES]);
    expect(SCOPES).not.toContain("publish_to_groups");
  });

  it("takes a state once, within 10 minutes", () => {
    const now = new Date("2026-11-27T18:00:00Z");
    const doc = { orgId: "o1", uid: "u1", back: "https://app.cobunk.com", createdAt: "2026-11-27T17:55:00Z" };
    expect(stateProblem(doc, now)).toBeNull();
    expect(stateProblem(undefined, now)).toMatch(/already used/);
    expect(stateProblem({ ...doc, createdAt: "2026-11-27T17:49:00Z" }, now)).toMatch(/10 minutes/);
    expect(stateProblem({ ...doc, createdAt: "2026-11-27T18:05:00Z" }, now)).toMatch(/10 minutes/);
  });

  it("keeps only the Pages this person can post on", () => {
    const pages = readPages({ data: [
      { id: "111", name: "Riverside Rooms", access_token: "EAAB-token-111", tasks: ["ANALYZE", "ADVERTISE", "CREATE_CONTENT", "MANAGE"] },
      { id: "222", name: "Read only", access_token: "EAAB-token-222", tasks: ["ANALYZE"] },
      { id: "x/3", name: "Bad id", access_token: "EAAB-token-333" },
      { id: "444", name: "No token" },
    ] });
    expect(pages).toEqual([{ id: "111", name: "Riverside Rooms", token: "EAAB-token-111" }]);
    expect(readPages({})).toEqual([]);
  });

  it("sends the owner back to Integrations", () => {
    expect(backUrl("http://localhost:3100/", "connected")).toBe("http://localhost:3100/settings/integrations?facebook=connected");
    expect(backUrl("https://app.cobunk.com", "error", "You didn't allow CoBunk")).toBe("https://app.cobunk.com/settings/integrations?facebook=error&why=You+didn%27t+allow+CoBunk");
  });
});

describe("posting", () => {
  it("checks every post again on the server", () => {
    expect(postProblems("2 furnished rooms open in Riverside. $850 a month.")).toEqual([]);
    expect(postProblems("")).toEqual(["The post is empty."]);
    expect(postProblems("Rooms open, women only")[0]).toMatch(/protected trait/);
    expect(postProblems("No section 8")[0]).toMatch(/protected trait/);
    expect(postProblems("A VA-approved home")[0]).toMatch(/approval/);
    expect(postProblems("Rent guaranteed")[0]).toMatch(/guarantee/);
    expect(postProblems("24/7 supervision")[0]).toMatch(/care/);
    expect(postProblems("x".repeat(2001))[0]).toMatch(/under 2000/);
  });

  it("only takes the company's own photos, up to 4", () => {
    expect(photoPathsOk("o1", undefined)).toEqual([]);
    expect(photoPathsOk("o1", ["orgs/o1/team/f1/room.jpg"])).toEqual(["orgs/o1/team/f1/room.jpg"]);
    expect(photoPathsOk("o1", ["orgs/o2/team/f1/room.jpg"])).toBeNull();
    expect(photoPathsOk("o1", ["orgs/o1/fromMembers/u/f/r.jpg"])).toBeNull();
    expect(photoPathsOk("o1", ["orgs/o1/../o2/x.jpg"])).toBeNull();
    expect(photoPathsOk("o1", Array(5).fill("orgs/o1/team/f/r.jpg"))).toBeNull();
  });

  it("links to the post", () => {
    expect(permalinkOf("111_999")).toBe("https://www.facebook.com/111/posts/999");
    expect(permalinkOf("111_999", "https://www.facebook.com/RiversideRooms/posts/pfbid0abc")).toBe("https://www.facebook.com/RiversideRooms/posts/pfbid0abc");
    expect(permalinkOf("111_999", "javascript:alert(1)")).toBe("https://www.facebook.com/111/posts/999");
  });

  it("says Meta's errors plainly", () => {
    expect(graphError({ error: { code: 190, message: "Error validating access token" } })).toMatch(/connect it again/);
    expect(graphError({ error: { code: 368 } })).toMatch(/limiting/);
    expect(graphError({ error: { code: 200 } })).toMatch(/permission/);
    expect(graphError({})).toMatch(/didn't answer/);
  });
});

describe("the AI's post", () => {
  const facts = { company: "Riverside Rooms", where: "marketplace", kind: "rooms_open", city: "Riverside", area: "Birch Ln", price: 800, rooms: 1, draft: "1 furnished private room open in Riverside" };

  it("reads only checked facts", () => {
    expect(readFacts({ ...facts, where: "tiktok" })).toBeNull();
    expect(readFacts({ ...facts, draft: "" })).toBeNull();
    const f = readFacts({ ...facts, price: -5, rules: ["Quiet hours", 7, "Guests"] })!;
    expect(f.price).toBeUndefined();
    expect(f.rules).toEqual(["Quiet hours", "Guests"]);
    const t = factsText(f);
    expect(t).toContain("Street (no house number): Birch Ln");
    expect(t).toContain("CoBunk's draft:\n1 furnished private room open in Riverside");
  });

  it("refuses an AI post that fails a check", () => {
    expect(readAiPost(JSON.stringify({ title: "Room in Riverside", text: "Furnished room near Birch Ln, $800 a month." }), "marketplace").problems).toEqual([]);
    expect(readAiPost(JSON.stringify({ title: "Room", text: "Perfect for seniors" }), "marketplace").problems[0]).toMatch(/protected trait/);
    expect(readAiPost(JSON.stringify({ title: "Room", text: "Room at 9 Birch Ln" }), "marketplace").problems).toContain("It shows a house number.");
    expect(readAiPost(JSON.stringify({ title: "Room", text: "Apply at https://x.y" }), "marketplace").problems).toContain("Marketplace posts can't have links.");
    expect(readAiPost(JSON.stringify({ text: "Room open" }), "marketplace").problems).toContain("A Marketplace listing needs a title.");
    expect(readAiPost("not json", "group").problems).toHaveLength(1);
    expect(readAiPost(JSON.stringify({ title: "T", text: "Room open" }), "group").title).toBeUndefined();
  });
});
