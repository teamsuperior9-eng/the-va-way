import { describe, expect, it } from "vitest";
import { textToHtml } from "./email-html";

describe("textToHtml", () => {
  it("links web addresses and keeps the full stop after one out of the link", () => {
    const h = textToHtml("See https://cobunk-app.web.app/today. Or www.fortwellliving.com, thanks");
    expect(h).toContain('<a href="https://cobunk-app.web.app/today" style="color:#1d4634">https://cobunk-app.web.app/today</a>. Or');
    expect(h).toContain('<a href="https://www.fortwellliving.com" style="color:#1d4634">www.fortwellliving.com</a>, thanks');
  });

  it("escapes everything else, so text can't become HTML", () => {
    const h = textToHtml('<script>x</script> & "q" javascript:alert(1)');
    expect(h).toContain("&lt;script&gt;x&lt;/script&gt; &amp; &quot;q&quot; javascript:alert(1)");
    expect(h).not.toContain("<script>");
    expect(h).not.toContain("<a ");
  });

  it("escapes a link's own characters", () => {
    expect(textToHtml("https://x.com/?a=1&b=2")).toContain('href="https://x.com/?a=1&amp;b=2"');
  });

  it("keeps line breaks", () => {
    expect(textToHtml("one\r\ntwo\nthree")).toContain("one<br>\ntwo<br>\nthree");
  });
});
