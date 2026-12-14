"use server";

import { revalidatePath } from "next/cache";
import { changeLanguage, signIn, signOut } from "../../../packages/web/auth-actions";
import { field, gateway, GatewayError, integer, languageFor, localizedError, translator, uuid } from "../../../packages/web/server";
import type { ActionState } from "../../../packages/web/types";

const platform = "access";
const actions = new Set(["view", "create", "start", "complete", "record_rfq", "submit_design", "review_design", "manage", "view_admin"]);
const categories = new Set(["project", "engineering", "finance", "security", "analytics"]);

export async function signInAction(_state: ActionState, data: FormData) {
  return signIn(platform, data);
}

export async function signOutAction() {
  await signOut(platform);
}

export async function localeAction(data: FormData) {
  await changeLanguage(platform, data);
}

export async function simulateAction(_state: ActionState, data: FormData): Promise<ActionState> {
  try {
    const userId = uuid(field(data, "userId", 36));
    const action = field(data, "action", 24);
    const category = field(data, "category", 20);
    if (!actions.has(action) || !categories.has(category)) throw new GatewayError(400, "invalid_input");

    const payload: Record<string, string | number> = { userId, action, category };
    if (data.get("projectId")) payload.projectId = uuid(field(data, "projectId", 36));
    if (data.get("productId")) payload.productId = uuid(field(data, "productId", 36));
    if (data.get("stage")) payload.stage = integer(data, "stage", 1, 18);
    const decision = await gateway<{ allowed: boolean; reason: string }>(platform, "/access/simulate", { payload });
    revalidatePath("/");
    return { decision };
  } catch (error) {
    return { error: localizedError(error, await languageFor(platform)) };
  }
}

export async function membershipAction(_state: ActionState, data: FormData): Promise<ActionState> {
  const language = await languageFor(platform);
  try {
    const userId = uuid(field(data, "userId", 36));
    const projectId = uuid(field(data, "projectId", 36));
    const operation = field(data, "operation", 10);
    if (operation !== "grant" && operation !== "revoke") throw new GatewayError(400, "invalid_input");
    await gateway(platform, "/access/membership", { payload: { userId, projectId, grant: operation === "grant" } });
    revalidatePath("/");
    return { success: translator(language)(["Project membership updated.", "تم تحديث عضوية المشروع."]) };
  } catch (error) {
    return { error: localizedError(error, language) };
  }
}
