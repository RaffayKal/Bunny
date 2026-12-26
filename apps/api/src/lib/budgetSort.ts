const USD_PER_UNIT: Record<string, number> = {
  USD: 1,
  EUR: 1.08,
  GBP: 1.27,
  AUD: 0.66,
  CAD: 0.73,
  NZD: 0.6,
  ZAR: 0.055,
  NGN: 0.00065,
  INR: 0.012,
  JPY: 0.0067,
  CNY: 0.14,
  BRL: 0.18,
  MXN: 0.058,
  CHF: 1.12,
  SEK: 0.095,
  NOK: 0.093,
  DKK: 0.145,
  PLN: 0.25,
  AED: 0.27,
  SGD: 0.74,
  HKD: 0.13,
  KRW: 0.00074,
  TRY: 0.029,
  PHP: 0.017,
  THB: 0.029,
  MYR: 0.22,
  IDR: 0.000063,
  PKR: 0.0036,
  BDT: 0.0084,
  EGP: 0.021,
  KES: 0.0077,
  GHS: 0.065,
};

export function budgetInUsd(amount: number, currency?: string | null) {
  const code = (currency || "USD").toUpperCase();
  const rate = USD_PER_UNIT[code] ?? 1;
  return amount * rate;
}

export function sortJobsByBudget<T extends { budgetAmount: number; currency?: string | null; createdAt?: Date | string }>(
  jobs: T[],
  direction: "asc" | "desc",
) {
  return [...jobs].sort((left, right) => {
    const delta = budgetInUsd(left.budgetAmount, left.currency) - budgetInUsd(right.budgetAmount, right.currency);
    if (delta !== 0) return direction === "asc" ? delta : -delta;
    const leftTime = left.createdAt ? new Date(left.createdAt).getTime() : 0;
    const rightTime = right.createdAt ? new Date(right.createdAt).getTime() : 0;
    return rightTime - leftTime;
  });
}
