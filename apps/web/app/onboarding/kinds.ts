import type { OrganisationKind } from "@hvems/permissions";
import { PORTAL_INFO, type PortalId } from "../../lib/portals";

/**
 * The account types the onboarding form offers (decided 2 Dec 2026). In the
 * marketplace a person starts as a customer (post jobs); only then can they
 * apply to become a provider (`?as=provider`), which HVEMS verifies.
 * Companies pitch for work from the company portal instead.
 */
export function onboardingKinds(portal: PortalId, contexts: readonly { kind: OrganisationKind }[], as?: string | null): OrganisationKind[] {
  const kinds = PORTAL_INFO[portal].orgKinds;
  if (portal !== "market") return [...kinds];
  const isCustomer = contexts.some((c) => c.kind === "marketplace_customer");
  return isCustomer && as === "provider" ? ["provider"] : ["marketplace_customer"];
}

/** Whether this portal may create the given account type for this person (server check). */
export function mayCreateKind(portal: PortalId, contexts: readonly { kind: OrganisationKind }[], kind: OrganisationKind): boolean {
  if (!PORTAL_INFO[portal].orgKinds.includes(kind)) return false;
  if (portal === "market" && kind === "provider") return contexts.some((c) => c.kind === "marketplace_customer");
  return true;
}
