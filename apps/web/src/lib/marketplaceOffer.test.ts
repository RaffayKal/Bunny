import { describe, expect, it } from "vitest";
import { marketplaceOfferAmountCents } from "./marketplaceOffer";

describe("marketplace offer amount", () => {
  it("accepts a positive dollar amount", () => {
    expect(marketplaceOfferAmountCents("12.50")).toBe(1250);
  });

  it("rejects zero, negative, blank, and non-numeric amounts", () => {
    expect(marketplaceOfferAmountCents("0")).toBeNull();
    expect(marketplaceOfferAmountCents("0.00")).toBeNull();
    expect(marketplaceOfferAmountCents("-4")).toBeNull();
    expect(marketplaceOfferAmountCents("")).toBeNull();
    expect(marketplaceOfferAmountCents("abc")).toBeNull();
  });
});
