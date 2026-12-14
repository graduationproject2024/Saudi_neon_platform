import { cookies } from "next/headers";
import type { Language, Message, Platform } from "./types";

export const cookieNames = {
  factory: { session: "sfms_factory_session", locale: "sfms_factory_locale" },
  access: { session: "sfms_access_session", locale: "sfms_access_locale" },
} as const;

export async function languageFor(platform: Platform): Promise<Language> {
  const jar = await cookies();
  return jar.get(cookieNames[platform].locale)?.value === "en" ? "en" : "ar";
}

export function translator(language: Language) {
  return ([en, ar]: Message) => language === "ar" ? ar : en;
}

export class GatewayError extends Error {
  constructor(readonly status: number, readonly code: string) {
    super(code);
  }
}

type GatewayOptions = {
  payload?: Record<string, string | number | boolean>;
  anonymous?: boolean;
};

export async function gateway<T>(platform: Platform, path: string, options: GatewayOptions = {}) {
  const jar = await cookies();
  const token = options.anonymous ? undefined : jar.get(cookieNames[platform].session)?.value;
  if (!options.anonymous && !token) throw new GatewayError(401, "session_required");

  const headers = new Headers({ Accept: "application/json" });
  if (token) headers.set("Authorization", `Bearer ${token}`);
  if (options.payload) headers.set("Content-Type", "application/json");

  const base = process.env.SFMS_API_URL ?? "http://127.0.0.1:4100";
  let response: Response;
  try {
    response = await fetch(new URL(path, base), {
      method: options.payload ? "POST" : "GET",
      headers,
      body: options.payload ? JSON.stringify(options.payload) : undefined,
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    throw new GatewayError(503, "unavailable");
  }
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const candidate = body && typeof body === "object" && "code" in body ? body.code : null;
    throw new GatewayError(response.status, typeof candidate === "string" ? candidate.toLowerCase() : "request_failed");
  }
  if (body === null) throw new GatewayError(502, "unavailable");
  return body as T;
}

const messages: Record<string, Message> = {
  invalid_credentials: ["The email or password was not accepted.", "البريد الإلكتروني أو كلمة المرور غير صحيحة."],
  login_failed: ["The email or password was not accepted.", "البريد الإلكتروني أو كلمة المرور غير صحيحة."],
  admin_required: ["This account lacks access to the Access Control Center or its second factor is unverified.", "الحساب لا يملك صلاحية دخول مركز الصلاحيات أو لم يتم التحقق من عامل المصادقة الثاني."],
  factory_required: ["This account lacks access to Factory Management.", "الحساب لا يملك صلاحية دخول إدارة المصنع."],
  mfa_required: ["This account needs a verified second factor to enter the access center.", "يتطلب دخول مركز الصلاحيات عاملاً ثانياً موثقاً لهذا الحساب."],
  stale_version: ["This product changed. Reload the page and try again.", "تغيّر سجل المنتج. أعد تحميل الصفحة ثم حاول مجدداً."],
  idempotency_conflict: ["This request key was already used for a different action. Reload the page before continuing.", "استُخدم معرّف الطلب لإجراء آخر. أعد تحميل الصفحة قبل المتابعة."],
  stage_locked: ["This stage is locked until its release requirements are available.", "هذه المرحلة مقفلة إلى حين إتاحة متطلبات إصدارها."],
  rfq_required: ["Register the RFQ reference and scope before completing this stage.", "سجّل مرجع طلب التسعير ونطاقه قبل إكمال المرحلة."],
  design_required: ["The current drawing revision requires a review by another employee.", "تتطلب المراجعة الحالية للرسم اعتماد موظف آخر."],
  design_unreviewed: ["The current drawing revision requires a review by another employee.", "تتطلب المراجعة الحالية للرسم اعتماد موظف آخر."],
  design_review_required: ["The current drawing revision requires a review by another employee.", "تتطلب المراجعة الحالية للرسم اعتماد موظف آخر."],
  stale_design: ["This drawing revision is no longer current. Reload the page before reviewing.", "هذا الإصدار من الرسم لم يعد سارياً. أعد تحميل الصفحة قبل المراجعة."],
  design_already_reviewed: ["This drawing revision has been reviewed.", "تمت مراجعة إصدار الرسم بالفعل."],
  rfq_already_recorded: ["An RFQ is already recorded for this product.", "يوجد طلب تسعير مسجل لهذا المنتج."],
  product_unavailable: ["The requested product is unavailable.", "المنتج المطلوب غير متاح."],
  blocking_issue: ["An unresolved issue is blocking this stage.", "توجد مشكلة لم تُحل وتمنع تقدم المرحلة."],
  membership_invalid: ["Check the employee and project selected for this membership change.", "تحقق من الموظف والمشروع المحددين لتغيير العضوية."],
  self_review: ["A different employee must review this drawing revision.", "يجب أن يراجع هذا الإصدار موظف آخر."],
  invalid_transition: ["This action is unavailable in the current stage or status.", "هذا الإجراء غير متاح في المرحلة أو الحالة الحالية."],
  invalid_state: ["This action is unavailable in the current stage or status.", "هذا الإجراء غير متاح في المرحلة أو الحالة الحالية."],
  permission_required: ["Your account does not have permission for this action.", "حسابك لا يملك صلاحية تنفيذ هذا الإجراء."],
  invalid_input: ["Check the form values and try again.", "تحقق من بيانات النموذج ثم حاول مجدداً."],
  unavailable: ["The workspace service is temporarily unavailable. Try again shortly.", "خدمة مساحة العمل غير متاحة مؤقتاً. حاول مجدداً بعد قليل."],
};

export function localizedError(error: unknown, language: Language, signingIn = false) {
  const t = translator(language);
  if (!(error instanceof GatewayError)) return t(messages.unavailable);
  const statusMessage: Record<number, Message> = {
    400: messages.invalid_input,
    401: signingIn ? messages.invalid_credentials : ["Sign in again to continue.", "سجّل الدخول مجدداً للمتابعة."],
    403: ["Your account does not have permission for this action.", "حسابك لا يملك صلاحية تنفيذ هذا الإجراء."],
    404: ["The requested record is unavailable.", "السجل المطلوب غير متاح."],
    409: messages.stale_version,
    422: messages.invalid_transition,
    423: messages.stage_locked,
    429: ["Too many requests. Try again shortly.", "أُرسلت طلبات كثيرة. حاول مجدداً بعد قليل."],
  };
  return t(messages[error.code] ?? statusMessage[error.status] ?? messages.unavailable);
}

export function isAccessError(error: unknown) {
  return error instanceof GatewayError && [401, 403].includes(error.status);
}

export function field(data: FormData, name: string, max: number, trim = true) {
  const value = data.get(name);
  if (typeof value !== "string") throw new GatewayError(400, "invalid_input");
  const result = trim ? value.trim() : value;
  if (!result || result.length > max || result.includes("\0")) throw new GatewayError(400, "invalid_input");
  return result;
}

export function integer(data: FormData, name: string, min: number, max: number) {
  const value = field(data, name, 12);
  if (!/^\d+$/.test(value)) throw new GatewayError(400, "invalid_input");
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number < min || number > max) throw new GatewayError(400, "invalid_input");
  return number;
}

export function dimension(data: FormData, name: string) {
  const value = field(data, name, 20);
  if (!/^\d+(?:\.\d{1,2})?$/.test(value)) throw new GatewayError(400, "invalid_input");
  const number = Number(value);
  if (number < .01 || number >= 10_000_000) throw new GatewayError(400, "invalid_input");
  return number;
}

export const uuidPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

export function uuid(value: string) {
  if (!uuidPattern.test(value)) throw new GatewayError(400, "invalid_input");
  return value;
}

export function dateLabel(value: string, language: Language) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat(language === "ar" ? "ar-SA-u-ca-gregory" : "en-GB", {
    timeZone: "Asia/Riyadh", dateStyle: "medium", timeStyle: "short",
  }).format(date);
}
