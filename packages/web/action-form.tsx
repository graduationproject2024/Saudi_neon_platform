"use client";

import { startTransition, useActionState } from "react";
import type { FormEvent, ReactNode } from "react";
import type { ActionState, Language } from "./types";

export type FormAction = (state: ActionState, data: FormData) => Promise<ActionState>;

type Props = {
  action: FormAction;
  children: ReactNode;
  language: Language;
  submit: string;
  className?: string;
  variant?: "primary" | "secondary";
  notice?: ReactNode;
};

const reasons: Record<string, [string, string]> = {
  allow: ["An applicable grant permits this request.", "هناك إذن سارٍ يتيح هذا الطلب."],
  allowed: ["An applicable grant permits this request.", "هناك إذن سارٍ يتيح هذا الطلب."],
  deny: ["An explicit restriction takes precedence.", "تسري قاعدة المنع الصريح لهذا الطلب."],
  explicit_deny: ["An explicit restriction takes precedence.", "تسري قاعدة المنع الصريح لهذا الطلب."],
  membership: ["The account has no membership in this project.", "الحساب ليس عضواً في هذا المشروع."],
  no_membership: ["The account has no membership in this project.", "الحساب ليس عضواً في هذا المشروع."],
  default_deny: ["There is no applicable active grant.", "لا يوجد إذن فعّال ينطبق على هذا الطلب."],
  no_grant: ["There is no applicable active grant.", "لا يوجد إذن فعّال ينطبق على هذا الطلب."],
  not_allowed: ["No applicable permission authorizes this request.", "لا توجد صلاحية تنطبق على هذا الطلب."],
  scope: ["The selected record does not belong to this scope.", "السجل المحدد لا ينتمي إلى هذا النطاق."],
  invalid_scope: ["The selected record does not belong to this scope.", "السجل المحدد لا ينتمي إلى هذا النطاق."],
  inactive_user: ["The selected account is inactive.", "الحساب المحدد غير نشط."],
  inactive: ["The selected account is inactive.", "الحساب المحدد غير نشط."],
};

export function ActionForm({ action, children, language, submit, className, variant = "primary", notice }: Props) {
  const [state, send, busy] = useActionState(action, {});
  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    startTransition(() => send(data));
  }
  const arabic = language === "ar";
  const decision = state.decision;
  const reason = decision && reasons[decision.reason.toLowerCase().replaceAll("-", "_")];
  return (
    <form action={send} onSubmit={handleSubmit} className={`action-form ${className ?? ""}`}>
      {children}
      {notice}
      <div className="form-footer">
        <button className={`button button-${variant}`} type="submit" disabled={busy}>
          {busy ? (arabic ? "جارٍ التنفيذ…" : "Working…") : submit}
        </button>
      </div>
      {state.error && <p className="message message-error" role="alert">{state.error}</p>}
      {state.success && <p className="message message-success" role="status">{state.success}</p>}
      {decision && (
        <div className={`message ${decision.allowed ? "message-success" : "message-error"}`} role="status">
          <strong>{decision.allowed ? (arabic ? "مسموح" : "Allowed") : (arabic ? "مرفوض" : "Denied")}</strong>
          <span>{reason?.[arabic ? 1 : 0] ?? (arabic ? "السبب" : "Reason")} <bdi className="identifier">{reason ? "" : decision.reason}</bdi></span>
        </div>
      )}
    </form>
  );
}
