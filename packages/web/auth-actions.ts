import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cookieNames, field, gateway, languageFor, localizedError } from "./server";
import type { ActionState, Platform } from "./types";

function cookieOptions(maxAge: number) {
  return {
    path: "/",
    httpOnly: true,
    secure: process.env.SFMS_SECURE_COOKIES !== "false" && process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    maxAge,
  };
}

export async function signIn(platform: Platform, data: FormData): Promise<ActionState> {
  try {
    const email = field(data, "email", 254);
    const password = field(data, "password", 256, false);
    const session = await gateway<{ token: string; name: string; expiresIn: number }>(platform, "/auth/sign-in", {
      payload: { email, password, platform }, anonymous: true,
    });
    if (typeof session.token !== "string" || !session.token || !Number.isFinite(session.expiresIn)) {
      throw new Error("Invalid session contract");
    }
    const lifetime = Math.max(1, Math.min(3600, Math.trunc(session.expiresIn)));
    const jar = await cookies();
    jar.set(cookieNames[platform].session, session.token, cookieOptions(lifetime));
  } catch (error) {
    return { error: localizedError(error, await languageFor(platform), true) };
  }
  redirect("/");
}

export async function signOut(platform: Platform) {
  try {
    await gateway(platform, "/auth/sign-out", { payload: {} });
  } catch {
    // Clearing this application's cookie still signs the browser out locally.
  }
  const jar = await cookies();
  jar.set(cookieNames[platform].session, "", cookieOptions(0));
  redirect("/");
}

export async function changeLanguage(platform: Platform, data: FormData) {
  const locale = data.get("locale");
  if (locale !== "en" && locale !== "ar") return;
  const candidate = data.get("returnTo");
  const path = typeof candidate === "string" && /^\/(?:product\/[a-f0-9-]{36})?$/i.test(candidate)
    ? candidate
    : "/";
  const jar = await cookies();
  jar.set(cookieNames[platform].locale, locale, cookieOptions(365 * 86400));
  redirect(path);
}
