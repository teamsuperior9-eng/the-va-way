// A listing's photo is kept only when it's an https link on Zillow's or Craigslist's photo hosts.
import { describe, expect, it } from "vitest";
import { listingPhoto } from "./listing-photo";

describe("listing photos", () => {
  it("keeps https links on Zillow's and Craigslist's photo hosts", () => {
    expect(listingPhoto("https://photos.zillowstatic.com/fp/8a1b2c3d-cc_ft_1536.jpg")).toBe("https://photos.zillowstatic.com/fp/8a1b2c3d-cc_ft_1536.jpg");
    expect(listingPhoto(" https://images.craigslist.org/00a0a_kQx1_600x450.jpg ")).toBe("https://images.craigslist.org/00a0a_kQx1_600x450.jpg");
  });

  it("drops anything else", () => {
    for (const bad of [
      "http://photos.zillowstatic.com/fp/x.jpg",
      "https://zillowstatic.com.evil.example/x.jpg",
      "https://evil.example/photos.zillowstatic.com/x.jpg",
      "https://user:pw@photos.zillowstatic.com/x.jpg",
      "https://photos.zillowstatic.com:8443/x.jpg",
      "https://images.craigslist.org.evil.example/x.jpg",
      "https://craigslist.org/x.jpg",
      "javascript:alert(1)",
      "data:image/png;base64,AAAA",
      "not a link",
      `https://photos.zillowstatic.com/${"x".repeat(700)}.jpg`,
      42,
      undefined,
    ]) expect(listingPhoto(bad)).toBeUndefined();
  });
});
