// Deal math for rent-by-the-room houses. Pure functions, no UI.

export type LeaseInputs = {
  rooms: number; // rooms you will rent out
  peoplePerRoom: number;
  pricePerPerson: number; // monthly
  vacancyPct: number; // empty-bed reserve, percent of room income
  rent: number; // monthly rent paid to the landlord
  utilities: number; // monthly utilities & internet
  deposit: number;
  furnishing: number;
  otherStartup: number;
};

export type BuyInputs = {
  rooms: number;
  peoplePerRoom: number;
  pricePerPerson: number;
  vacancyPct: number;
  comps: number[]; // recent nearby sale prices
  repairs: number;
  askingPrice: number;
  down: number;
  years: number; // seller-finance term
  ratePct: number; // annual interest rate
  balloonYears: number;
  utilities: number;
  taxesInsurance: number; // monthly
  furnishing: number;
};

export type Verdict = "good" | "thin" | "loss";

export type LeaseResult = {
  income: number;
  vacancyLoss: number;
  costs: number;
  profit: number;
  roomsToCover: number;
  startupCash: number;
  paybackMonths: number | null;
  verdict: Verdict;
  message: string;
};

export type BuyResult = {
  arv: number;
  maxOffer: number;
  loan: number;
  payment: number;
  balloon: number;
  profit: number;
  cashToOpen: number;
  verdict: Verdict;
  message: string;
};

const n = (x: number) => (Number.isFinite(x) ? x : 0);

export function money(x: number): string {
  const r = Math.round(n(x));
  return (r < 0 ? "−$" : "$") + Math.abs(r).toLocaleString("en-US");
}

export function leaseDeal(i: LeaseInputs): LeaseResult {
  const perRoom = n(i.peoplePerRoom) * n(i.pricePerPerson);
  const income = n(i.rooms) * perRoom;
  const vacancyLoss = (income * n(i.vacancyPct)) / 100;
  const costs = n(i.rent) + n(i.utilities);
  const profit = income - vacancyLoss - costs;
  const roomsToCover = perRoom > 0 ? Math.ceil(costs / perRoom) : 0;
  const startupCash = n(i.deposit) + n(i.rent) + n(i.furnishing) + n(i.otherStartup);
  const paybackMonths = profit > 0 ? Math.round((startupCash / profit) * 10) / 10 : null;

  let verdict: Verdict;
  let message: string;
  if (profit <= 0) {
    verdict = "loss";
    message = "This house loses money at these numbers.";
  } else if (roomsToCover <= 1) {
    verdict = "good";
    message = "One room pays the rent and utilities. Every other room is profit.";
  } else {
    verdict = "thin";
    message = `It makes money, but it takes ${roomsToCover} rooms to cover rent. Negotiate the rent down or add people per room.`;
  }
  return { income, vacancyLoss, costs, profit, roomsToCover, startupCash, paybackMonths, verdict, message };
}

/** Monthly payment on an amortized loan. A 0% rate splits the loan evenly. */
export function monthlyPayment(loan: number, ratePct: number, years: number): number {
  const months = Math.round(n(years) * 12);
  if (months <= 0 || loan <= 0) return 0;
  const r = n(ratePct) / 1200;
  if (r === 0) return loan / months;
  return (loan * r) / (1 - Math.pow(1 + r, -months));
}

/** Loan balance left after `afterYears` of payments. */
export function balanceAfter(loan: number, ratePct: number, years: number, afterYears: number): number {
  const pmt = monthlyPayment(loan, ratePct, years);
  const k = Math.min(Math.round(n(years) * 12), Math.round(n(afterYears) * 12));
  const r = n(ratePct) / 1200;
  const bal = r === 0 ? loan - pmt * k : loan * Math.pow(1 + r, k) - (pmt * (Math.pow(1 + r, k) - 1)) / r;
  return Math.max(0, bal);
}

export function buyDeal(i: BuyInputs): BuyResult {
  const comps = i.comps.filter((c) => c > 0);
  const arv = comps.length ? comps.reduce((a, b) => a + b, 0) / comps.length : 0;
  const maxOffer = arv * 0.7 - n(i.repairs);
  const loan = Math.max(0, n(i.askingPrice) - n(i.down));
  const payment = monthlyPayment(loan, i.ratePct, i.years);
  const balloon = balanceAfter(loan, i.ratePct, i.years, i.balloonYears);
  const income = n(i.rooms) * n(i.peoplePerRoom) * n(i.pricePerPerson);
  const profit = income - (income * n(i.vacancyPct)) / 100 - payment - n(i.utilities) - n(i.taxesInsurance);
  const cashToOpen = n(i.down) + n(i.repairs) + n(i.furnishing);
  const underMax = n(i.askingPrice) <= maxOffer;

  let verdict: Verdict = profit <= 0 ? "loss" : underMax ? "good" : "thin";
  const message = profit <= 0
    ? "The rooms don't cover the payment and bills at these numbers."
    : underMax
      ? "Asking price is at or under your max offer."
      : `Asking price is ${money(n(i.askingPrice) - maxOffer)} over your max offer. Counter, or ask for seller financing.`;
  if (arv === 0) verdict = profit > 0 ? "thin" : "loss";
  return { arv, maxOffer, loan, payment, balloon, profit, cashToOpen, verdict, message };
}

/** Median of positive numbers, or 0. */
export function median(values: number[]): number {
  const v = values.filter((x) => x > 0).sort((a, b) => a - b);
  if (!v.length) return 0;
  const mid = Math.floor(v.length / 2);
  return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
}
