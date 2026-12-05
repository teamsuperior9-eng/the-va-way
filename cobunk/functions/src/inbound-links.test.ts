import { describe, expect, it } from "vitest";
import { htmlToText } from "./inbound";

describe("htmlToText keeps links", () => {
  it("puts a link's web address after its words", () => {
    expect(htmlToText('<p>Pay at <a href="https://pay.example.com/r/12?a=1&amp;b=2">this page</a> today.</p>'))
      .toBe("Pay at this page (https://pay.example.com/r/12?a=1&b=2) today.");
  });

  it("doesn't repeat an address that is already the link's words", () => {
    expect(htmlToText('<a href="https://www.fortwellliving.com/">fortwellliving.com</a>')).toBe("fortwellliving.com");
  });

  it("leaves out mailto, javascript and image-only links", () => {
    expect(htmlToText('<a href="mailto:a@b.com">Email us</a> <a href="javascript:alert(1)">x</a> <a href="https://t.co/1"><img src="logo.png"></a>'))
      .toBe("Email us x");
  });
});
