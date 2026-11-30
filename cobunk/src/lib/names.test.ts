import { describe, expect, it } from "vitest";
import { firstName } from "./names";

describe("the first name in Hi [First Name],", () => {
  it("takes the first name, past any title", () => {
    expect(firstName("Rosa Alvarez")).toBe("Rosa");
    expect(firstName("Ms. Rosa Alvarez")).toBe("Rosa");
    expect(firstName("Dr Kim Lee")).toBe("Kim");
    expect(firstName("  Calvin   B. ")).toBe("Calvin");
  });

  it("keeps the title when there's only a last name, never a bare Ms.", () => {
    expect(firstName("Ms. Alvarez")).toBe("Ms. Alvarez");
    expect(firstName("Mrs Lopez")).toBe("Mrs. Lopez");
    expect(firstName("Ms.")).toBe("Ms.");
  });
});
