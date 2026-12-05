import { describe, expect, it } from "vitest";
import { linkPieces, shortAddress } from "./linkify";

describe("linkPieces", () => {
  it("finds http(s) and www. addresses, leaving the full stop after one", () => {
    expect(linkPieces("Apply at https://x.com/apply. Or www.y.org, ok")).toEqual([
      { text: "Apply at " },
      { text: "https://x.com/apply", href: "https://x.com/apply" },
      { text: ". Or " },
      { text: "www.y.org", href: "https://www.y.org" },
      { text: ", ok" },
    ]);
  });

  it("reads the address out of an email's link, words (https://…)", () => {
    expect(linkPieces("this page (https://pay.example.com/r/12?a=1&b=2) today")[1]).toEqual({
      text: "https://pay.example.com/r/12?a=1&b=2",
      href: "https://pay.example.com/r/12?a=1&b=2",
    });
  });

  it("never links javascript: or other kinds", () => {
    expect(linkPieces("javascript:alert(1) mailto:a@b.com ftp://x")).toEqual([{ text: "javascript:alert(1) mailto:a@b.com ftp://x" }]);
  });

  it("leaves text with no address as one piece", () => {
    expect(linkPieces("Hello there")).toEqual([{ text: "Hello there" }]);
  });
});

describe("shortAddress", () => {
  it("drops https:// and shortens a long one", () => {
    expect(shortAddress("https://x.com/")).toBe("x.com");
    expect(shortAddress(`https://x.com/${"a".repeat(80)}`)).toHaveLength(60);
  });
});
