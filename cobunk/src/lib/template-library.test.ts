import { describe, expect, it } from "vitest";
import { seed } from "./seed";
import { LP_SNIPPETS } from "./launch-pack";
import { templateChoices } from "./message-center";
import { setBuiltIn } from "./ops-automations";
import { BUILT_INS, flatSteps } from "./workflows";

const NOW = "2026-12-01T15:00:00.000Z";
import {
  addTemplate, hiddenTemplates, hideTemplate, isCustomTemplate, isEditedTemplate, resetTemplate, restoreTemplate, saveTemplateEdit, snippetFor, templateCatalog,
} from "./template-library";

const own = {
  key: "custom-house-note",
  group: "members" as const,
  channel: "email" as const,
  title: "A note for the house",
  when: "When the whole house needs the same update",
  subject: "A note for everyone at {house_address}",
  body: "Hi {first_name},\n\nA quick note for everyone at the house.\n\n{sign_off}",
};

describe("template library", () => {
  it("puts every Launch Pack message in its real group, never in Launch Pack", () => {
    expect(LP_SNIPPETS.length).toBeGreaterThan(20);
    expect(LP_SNIPPETS.every((x) => x.group !== "launch")).toBe(true);
    expect(templateChoices().every((x) => x.group !== "launch" || !x.key.startsWith("lp-"))).toBe(true);
  });

  it("edits one company's copy without changing the built-in", () => {
    const s = seed();
    const built = snippetFor(s, "move-in-confirm")!;
    const changed = saveTemplateEdit(s, "move-in-confirm", { title: "Our move-in note", body: "Our own words." });
    expect(snippetFor(s, "move-in-confirm")).toEqual(built);
    expect(snippetFor(changed, "move-in-confirm")).toMatchObject({ title: "Our move-in note", body: "Our own words.", group: built.group, channel: built.channel });
    expect(isEditedTemplate(changed, "move-in-confirm")).toBe(true);
    expect(isEditedTemplate(resetTemplate(changed, "move-in-confirm"), "move-in-confirm")).toBe(false);
  });

  it("hides a built-in and restores it with the company's edit still there", () => {
    const s = saveTemplateEdit(seed(), "move-in-confirm", { title: "Our move-in note" });
    const hidden = hideTemplate(s, "move-in-confirm");
    expect(snippetFor(hidden, "move-in-confirm")).toBeUndefined();
    expect(hiddenTemplates(hidden).some((x) => x.key === "move-in-confirm")).toBe(true);
    expect(snippetFor(restoreTemplate(hidden, "move-in-confirm"), "move-in-confirm")?.title).toBe("Our move-in note");
  });

  it("gives a built-in journey the company's words when it is switched on", () => {
    const s = saveTemplateEdit(seed(), "move-in-confirm", { body: "Our own move-in words." });
    const builtIn = BUILT_INS.find((b) => flatSteps(b.steps((n) => n)).some((x) => x.config.snippet === "move-in-confirm"))!;
    const { state, problems } = setBuiltIn(s, builtIn.key, true, undefined, NOW);
    expect(problems).toEqual([]);
    const w = state.workflows.find((x) => x.builtIn === builtIn.key)!;
    const step = flatSteps(w.steps).find((x) => x.config.snippet === "move-in-confirm")!;
    expect(step.config.body).toBe("Our own move-in words.");
  });

  it("adds, edits and deletes a company's own template", () => {
    const added = addTemplate(seed(), own);
    expect(isCustomTemplate(added, own.key)).toBe(true);
    expect(snippetFor(added, own.key)?.body).toContain("A quick note");
    const edited = saveTemplateEdit(added, own.key, { title: "Our house note" });
    expect(snippetFor(edited, own.key)?.title).toBe("Our house note");
    expect(snippetFor(hideTemplate(edited, own.key), own.key)).toBeUndefined();
    expect(templateCatalog(added).some((x) => x.key === own.key)).toBe(true);
  });
});
