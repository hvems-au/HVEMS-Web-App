"use server";
import { revalidatePath } from "next/cache";
import { requestExport } from "@hvems/api-client";
import { errorState, type ActionState } from "@/lib/actions";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/** "Email me a complete export": queues a background export (RPT-05); the database checks access and limits. */
export async function requestExportAction(
  orgId: string,
  kind: "full_export" | "report",
  reportKey?: string,
  filters?: Record<string, string>,
): Promise<ActionState<{ id: string }>> {
  try {
    const db = await createSupabaseServerClient();
    const id = await requestExport(db, orgId, kind, reportKey ?? null, filters ?? {});
    revalidatePath(`/customer/${orgId}/exports`);
    revalidatePath(`/provider/${orgId}/exports`);
    return { status: "success", data: { id }, message: "We'll email you a link when it's ready." };
  } catch (e) {
    return errorState(e);
  }
}
