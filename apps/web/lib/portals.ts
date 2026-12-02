/**
 * HVEMS portals (ADR-009). One Next.js app serves five separate sign-in
 * portals, chosen by the request host:
 *
 *   admin     Super Admin console (HVEMS staff only)
 *   company   company organisations; companies also reach the marketplace here
 *   market    the marketplace: marketplace-only customers (post jobs) and
 *             service providers (find work), with a switch between the two
 *   provider  retired as a separate portal (2 Dec 2026): providers use the
 *             marketplace; the old provider host only redirects there
 *   driver    retired as a separate portal (13 Nov 2026): operators sign in on
 *             the company portal (Operator ID + PIN, or a QR label); the old
 *             operator host only redirects there, so printed labels keep working
 *
 * Supabase session cookies are host-only, so each portal has its own session
 * (spec §2.5 "separate sessions"); moving between portals uses a single-use
 * handoff (app/auth/handoff). Safe for the proxy (no server-only imports).
 */
import type { OrganisationKind } from "@hvems/permissions";

export const PORTALS = ["admin", "company", "market", "provider", "driver"] as const;
export type PortalId = (typeof PORTALS)[number];

const DEFAULT_HOSTS: Record<PortalId, string> = {
  admin: "admin.localhost:3000",
  company: "company.localhost:3000",
  market: "market.localhost:3000",
  provider: "provider.localhost:3000",
  driver: "driver.localhost:3000",
};

const ENV_KEYS: Record<PortalId, string> = {
  admin: "ADMIN_HOST",
  company: "COMPANY_HOST",
  market: "MARKET_HOST",
  provider: "PROVIDER_HOST",
  driver: "DRIVER_HOST",
};

export function portalHost(portal: PortalId): string {
  return (process.env[ENV_KEYS[portal]] || DEFAULT_HOSTS[portal]).toLowerCase();
}

export function portalForHost(host: string | null | undefined): PortalId | null {
  if (!host) return null;
  const h = host.toLowerCase();
  return PORTALS.find((p) => portalHost(p) === h) ?? null;
}

/** Local development hosts use http; everything else https. */
export function portalOrigin(portal: PortalId): string {
  const host = portalHost(portal);
  const local = /^(?:[a-z0-9-]+\.)*localhost(?::\d+)?$/.test(host) || host.startsWith("127.0.0.1");
  return `${local ? "http" : "https"}://${host}`;
}

/** The live portal (production), printed on equipment labels while testing locally. */
export const LIVE_PORTAL_URL = "https://portal.hvems.com.au";

/**
 * The address printed on QR labels (operators sign in on the company portal).
 * Labels outlive test builds, so a local development host is never printed:
 * the live address is used instead.
 */
export function printedDriverUrl(): string {
  const origin = portalOrigin("company");
  return origin.startsWith("http://") ? LIVE_PORTAL_URL : origin;
}

/** Which portal an organisation of each kind is used in. */
export const PORTAL_FOR_ORG_KIND: Record<OrganisationKind, Extract<PortalId, "company" | "market">> = {
  company: "company",
  marketplace_customer: "market",
  provider: "market",
};

/** Retired hosts that only redirect (same path) to the portal that took them over. */
export const REDIRECT_PORTALS: Partial<Record<PortalId, { to: PortalId; prefix: string }>> = {
  driver: { to: "company", prefix: "/driver" },
  provider: { to: "market", prefix: "" },
};

export interface PortalInfo {
  name: string;
  loginTitle: string;
  loginSubtitle: string;
  /** Organisation kinds served; empty for the console and the driver portal. */
  orgKinds: readonly OrganisationKind[];
  /** Self-service sign-up offered on this portal. */
  signUp: boolean;
  /** URL prefixes this portal serves, besides the shared public routes. */
  prefixes: readonly string[];
  home: string;
}

export const PORTAL_INFO: Record<PortalId, PortalInfo> = {
  admin: {
    name: "Super Admin console",
    loginTitle: "Administrator Login",
    loginSubtitle: "For HVEMS staff only.",
    orgKinds: [],
    signUp: false,
    prefixes: ["/admin", "/account/security"],
    home: "/admin",
  },
  company: {
    name: "Company portal",
    loginTitle: "Company Login",
    loginSubtitle: "Your fleet, inspections, defects and maintenance in one place.",
    orgKinds: ["company"],
    signUp: true,
    // One sign-in for everyone in a company: staff by email, operators by
    // Operator ID + PIN or a QR label (the operator view lives under /driver).
    prefixes: ["/customer", "/onboarding", "/select-context", "/account", "/driver"],
    home: "/select-context",
  },
  market: {
    name: "Marketplace",
    loginTitle: "Marketplace Login",
    loginSubtitle: "Post a job and hire verified providers, or find work as a verified provider.",
    // Marketplace customers and providers share one sign-in; a header switch moves between the two.
    orgKinds: ["marketplace_customer", "provider"],
    signUp: true,
    prefixes: ["/customer", "/provider", "/onboarding", "/select-context", "/account"],
    home: "/select-context",
  },
  provider: {
    name: "Provider portal",
    loginTitle: "Provider Login",
    loginSubtitle: "Providers now sign in on the marketplace.",
    orgKinds: [],
    signUp: false,
    prefixes: [],
    home: "/select-context",
  },
  driver: {
    name: "Operator sign-in",
    loginTitle: "Operator Sign-in",
    loginSubtitle: "Scan the code on the vehicle or machine, then enter your Operator ID and PIN.",
    orgKinds: [],
    signUp: false,
    prefixes: ["/driver"],
    home: "/driver",
  },
};

/** Routes every portal except the driver portal serves (sign-in, recovery, callbacks). */
export const AUTH_PREFIXES = ["/login", "/sign-up", "/forgot-password", "/reset-password", "/check-email", "/continue", "/auth", "/invite"] as const;

export function startsWithAny(pathname: string, prefixes: readonly string[]): boolean {
  return prefixes.some((p) => pathname === p || pathname.startsWith(p + "/"));
}
