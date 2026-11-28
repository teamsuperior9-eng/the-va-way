import { describe, expect, it } from "vitest";
import { seed } from "./seed";
import { leadRows, rowFor } from "./leads";
import { savePost } from "./ops-grow";

const NOW = "2026-11-27T18:00:00.000Z";

describe("one list of leads", () => {
  it("puts leads and Facebook posts that aren't leads yet in the same list, by stage", () => {
    const s = seed();
    const rows = leadRows(s);
    expect(rows).toHaveLength(s.leads.length + s.posts.filter((p) => !p.leadId).length);
    const stage = (key: string) => rows.find((r) => r.key === key)?.stage;
    expect(stage("l-juniper")).toBe("interested");
    expect(stage("l-cedar")).toBe("deal");
    expect(stage("l-poplar")).toBe("closed");
    expect(stage("l-aspen")).toBe("contact");
    expect(stage("post-1")).toBe("found");
    expect(stage("post-2")).toBe("waiting");
    expect(stage("post-6")).toBe("closed");
    expect(rows[0].stage).toBe("interested");
    expect(rows.find((r) => r.key === "post-1")!.check.label).not.toBe("Need details");
  });

  it("keeps a post selected after it becomes a lead", () => {
    const s = savePost(seed(), "post-1", { address: "88 Elm St", ownerName: "Carol N.", phone: "(555) 010-0199", email: "" }, NOW);
    const rows = leadRows(s);
    const row = rowFor(rows, "post-1")!;
    expect(row.lead).toBeDefined();
    expect(row.post?.id).toBe("post-1");
    expect(row.source).toBe("facebook");
    expect(rows.filter((r) => r.post?.id === "post-1")).toHaveLength(1);
  });
});
