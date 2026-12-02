import { describe, expect, it } from "vitest";
import { mayCreateKind, onboardingKinds } from "./kinds";

const customer = [{ kind: "marketplace_customer" as const }];

describe("marketplace onboarding (customer first, then apply as a provider)", () => {
  it("starts a new marketplace user as a customer, even when asking to be a provider", () => {
    expect(onboardingKinds("market", [], null)).toEqual(["marketplace_customer"]);
    expect(onboardingKinds("market", [], "provider")).toEqual(["marketplace_customer"]);
    expect(mayCreateKind("market", [], "provider")).toBe(false);
  });

  it("lets a marketplace customer apply to become a provider", () => {
    expect(onboardingKinds("market", customer, "provider")).toEqual(["provider"]);
    expect(mayCreateKind("market", customer, "provider")).toBe(true);
  });

  it("keeps companies in the company portal", () => {
    expect(onboardingKinds("company", [], null)).toEqual(["company"]);
    expect(mayCreateKind("market", customer, "company")).toBe(false);
    expect(mayCreateKind("company", [], "provider")).toBe(false);
  });
});
