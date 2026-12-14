"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { changeLanguage, signIn, signOut } from "../../../packages/web/auth-actions";
import { dimension, field, gateway, GatewayError, integer, languageFor, localizedError, uuid } from "../../../packages/web/server";
import type { ActionState } from "../../../packages/web/types";

const platform = "factory";

export async function signInAction(_state: ActionState, data: FormData) {
  return signIn(platform, data);
}

export async function signOutAction() {
  await signOut(platform);
}

export async function localeAction(data: FormData) {
  await changeLanguage(platform, data);
}

export async function createProjectAction(_state: ActionState, data: FormData): Promise<ActionState> {
  let productId: string;
  try {
    const result = await gateway<{ productId: string }>(platform, "/factory/project", {
      payload: {
        name: field(data, "name", 160),
        subproject: field(data, "subproject", 160),
        product: field(data, "product", 160),
        key: uuid(field(data, "key", 36)),
      },
    });
    productId = uuid(result.productId);
  } catch (error) {
    return { error: localizedError(error, await languageFor(platform)) };
  }
  revalidatePath("/");
  redirect(`/product/${productId}`);
}

type ProductCommand =
  | { command: "start" | "complete"; version: number; key: string }
  | { command: "record_rfq"; reference: string; description: string }
  | { command: "submit_design"; reference: string; widthMm: number; heightMm: number; key: string }
  | { command: "review_design"; revision: number };

function commandPayload(data: FormData): ProductCommand {
  const command = field(data, "command", 24);
  switch (command) {
    case "start":
    case "complete":
      return { command, version: integer(data, "version", 0, 2_147_483_646), key: uuid(field(data, "key", 36)) };
    case "record_rfq":
      return { command, reference: field(data, "reference", 120), description: field(data, "description", 2000) };
    case "submit_design":
      return {
        command, reference: field(data, "reference", 120),
        widthMm: dimension(data, "widthMm"), heightMm: dimension(data, "heightMm"),
        key: uuid(field(data, "key", 36)),
      };
    case "review_design":
      return { command, revision: integer(data, "revision", 1, 2_147_483_647) };
    default:
      throw new GatewayError(400, "invalid_input");
  }
}

export async function changeProductAction(id: string, _state: ActionState, data: FormData): Promise<ActionState> {
  let path: string;
  try {
    path = `/product/${uuid(id)}`;
    await gateway(platform, `/factory${path}`, { payload: commandPayload(data) });
  } catch (error) {
    return { error: localizedError(error, await languageFor(platform)) };
  }
  revalidatePath(path);
  redirect(path);
}
