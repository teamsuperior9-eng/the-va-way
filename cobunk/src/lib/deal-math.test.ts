import { describe, expect, it } from "vitest";
import { balanceAfter, buyDeal, leaseDeal, median, money, monthlyPayment } from "./deal-math";

const pine = { rooms: 6, peoplePerRoom: 1, pricePerPerson: 1000, vacancyPct: 5, rent: 1500, utilities: 250, deposit: 1500, furnishing: 3000, otherStartup: 300 };

describe("leaseDeal", () => {
  it("matches the 418 Pine St example: $3,950 a month", () => {
    const r = leaseDeal(pine);
    expect(r.income).toBe(6000);
    expect(r.vacancyLoss).toBe(300);
    expect(r.profit).toBe(3950);
    expect(r.roomsToCover).toBe(2);
    expect(r.verdict).toBe("thin");
    expect(r.startupCash).toBe(1500 + 1500 + 3000 + 300);
    expect(r.paybackMonths).toBeCloseTo(1.6, 1);
  });

  it("is good when one room covers rent and utilities", () => {
    const r = leaseDeal({ ...pine, peoplePerRoom: 2 });
    expect(r.roomsToCover).toBe(1);
    expect(r.verdict).toBe("good");
  });

  it("flags a loss and has no payback", () => {
    const r = leaseDeal({ ...pine, rooms: 1, rent: 3000 });
    expect(r.profit).toBeLessThan(0);
    expect(r.verdict).toBe("loss");
    expect(r.paybackMonths).toBeNull();
  });

  it("survives empty inputs", () => {
    const r = leaseDeal({ ...pine, rooms: 0, peoplePerRoom: 0, pricePerPerson: NaN });
    expect(r.roomsToCover).toBe(0);
    expect(r.verdict).toBe("loss");
  });
});

describe("loan math", () => {
  it("splits a 0% loan evenly", () => {
    expect(monthlyPayment(120000, 0, 10)).toBe(1000);
    expect(balanceAfter(120000, 0, 10, 5)).toBe(60000);
  });

  it("amortizes a 6% 30-year loan", () => {
    expect(monthlyPayment(200000, 6, 30)).toBeCloseTo(1199.1, 1);
  });

  it("owes nothing after the full term", () => {
    expect(balanceAfter(100000, 5, 10, 10)).toBeCloseTo(0, 4);
  });
});

describe("buyDeal", () => {
  const base = { rooms: 3, peoplePerRoom: 2, pricePerPerson: 1000, vacancyPct: 5, comps: [118000, 124000, 131000, 109000, 126000], repairs: 15000, askingPrice: 65000, down: 10000, years: 10, ratePct: 0, balloonYears: 5, utilities: 250, taxesInsurance: 300, furnishing: 1500 };

  it("uses 70% of after-repair value minus repairs", () => {
    const r = buyDeal(base);
    expect(r.arv).toBe(121600);
    expect(r.maxOffer).toBeCloseTo(121600 * 0.7 - 15000, 6);
    expect(r.verdict).toBe("good");
    expect(r.payment).toBeCloseTo(55000 / 120, 6);
    expect(r.balloon).toBeCloseTo(27500, 6);
  });

  it("explains when asking is over the max offer", () => {
    const r = buyDeal({ ...base, askingPrice: 90000 });
    expect(r.verdict).toBe("thin");
    expect(r.message).toContain("over your max offer");
  });
});

describe("helpers", () => {
  it("formats money", () => {
    expect(money(3950)).toBe("$3,950");
    expect(money(-120.4)).toBe("−$120");
  });
  it("takes the median of positive values", () => {
    expect(median([900, 0, 1100, 1000])).toBe(1000);
    expect(median([900, 1000, 1100, 1200])).toBe(1050);
    expect(median([])).toBe(0);
  });
});
