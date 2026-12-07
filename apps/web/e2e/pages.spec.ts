import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { COMPANY_URL, PROVIDER_URL, asAccount, basePath, open } from "./helpers";

const COMPANY_PAGES = [
  "dashboard", "equipment", "inspections", "defects", "notifications", "maintenance", "work-orders", "technicians",
  "parts", "fuel", "costs", "documents", "reports", "reports/asset-register", "reports/marketplace",
  "reports/compliance", "reports/connection-fees", "reports/subscription-billing", "marketplace", "jobs", "jobs?within=50&sort=nearest",
  "proposals", "engagements", "verification", "team", "settings", "exports",
];
const PROVIDER_PAGES = ["dashboard", "jobs", "jobs?view=matching&within=100&sort=nearest", "proposals", "engagements", "verification", "billing", "settings", "exports"];
const AXE_PAGES = ["dashboard", "equipment", "defects", "work-orders", "marketplace", "jobs", "reports"];

/** Every main page opens without the error screen (smoke regression). */
test.describe("company portal, as Company Admin", () => {
  asAccount("companyAdmin");

  for (const p of COMPANY_PAGES) {
    test(`opens: ${p}`, async ({ page }) => {
      await open(page, `${COMPANY_URL}${basePath("companyAdmin")}/${p}`);
    });
  }

  /** WCAG 2.2 AA spot checks on critical journeys: no critical accessibility problems. */
  for (const p of AXE_PAGES) {
    test(`no critical accessibility issues: ${p}`, async ({ page }) => {
      await open(page, `${COMPANY_URL}${basePath("companyAdmin")}/${p}`);
      const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
      const critical = results.violations.filter((v) => v.impact === "critical");
      expect(critical.map((v) => `${v.id}: ${v.help} (${v.nodes.length})`), "critical accessibility issues").toEqual([]);
    });
  }

  test("@phone dashboard works at phone width", async ({ page }) => {
    await open(page, `${COMPANY_URL}${basePath("companyAdmin")}/dashboard`);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, "no sideways scrolling").toBeLessThanOrEqual(1);
  });
});

test.describe("provider portal, as Provider Owner", () => {
  asAccount("provider");

  for (const p of PROVIDER_PAGES) {
    test(`opens: ${p}`, async ({ page }) => {
      await open(page, `${PROVIDER_URL}${basePath("provider")}/${p}`);
    });
  }

  /** Providers use the marketplace address, with a Marketplace | Provider switch (ADR-009, 2 Dec 2026). */
  test("the provider dashboard has the Marketplace | Provider switch", async ({ page }) => {
    await open(page, `${PROVIDER_URL}${basePath("provider")}/dashboard`);
    const nav = page.getByRole("navigation", { name: "Switch dashboard" });
    await expect(nav.getByRole("link", { name: "Provider" })).toHaveAttribute("aria-current", "page");
    await expect(nav.getByRole("link", { name: "Marketplace" })).toBeVisible();
  });

  test("an export someone else asked for can't be opened", async ({ page }) => {
    // Streamed pages can't change the status code once started, so check what the person sees.
    await page.goto(`${PROVIDER_URL}${basePath("provider")}/exports/00000000-0000-4000-8000-000000000000`);
    await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
  });
});

test("the old provider address redirects to the marketplace", async ({ request }) => {
  const old = PROVIDER_URL.replace("market.", "provider.");
  test.skip(old === PROVIDER_URL, "No separate provider address configured");
  const res = await request.get(`${old}/login`, { maxRedirects: 0 });
  expect(res.status()).toBe(308);
  expect(res.headers().location).toContain(new URL(PROVIDER_URL).host);
});
