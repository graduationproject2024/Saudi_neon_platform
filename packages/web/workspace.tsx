import Link from "next/link";
import type { ReactNode } from "react";
import { ActionForm, type FormAction } from "./action-form";
import { translator } from "./server";
import type { Language, Message, Platform } from "./types";

type LocaleAction = (data: FormData) => Promise<void>;
type SignOutAction = () => Promise<void>;

const platformLabels: Record<Platform, Message> = {
  factory: ["Factory Management", "إدارة المصنع"],
  access: ["Access Control Center", "مركز التحكم بالصلاحيات"],
};

type LocaleProps = {
  language: Language;
  changeLocale: LocaleAction;
  returnTo?: string;
};

function LanguageButton({ language, changeLocale, returnTo = "/" }: LocaleProps) {
  const alternate = language === "ar" ? "en" : "ar";
  return (
    <form action={changeLocale}>
      <input type="hidden" name="locale" value={alternate} />
      <input type="hidden" name="returnTo" value={returnTo} />
      <button className="button button-language" type="submit" lang={alternate}>
        {alternate === "en" ? "English" : "العربية"}
      </button>
    </form>
  );
}

function Brand({ platform, language }: { platform: Platform; language: Language }) {
  return (
    <Link href="/" className="brand">
      <span className="brand-mark" aria-hidden="true"><span /></span>
      <span>
        <strong>{language === "ar" ? "سعودي نيون" : "Saudi Neon"}</strong>
        <small>{translator(language)(platformLabels[platform])}</small>
      </span>
    </Link>
  );
}

export function SignIn({ platform, language, changeLocale, action, notice }: LocaleProps & {
  platform: Platform;
  action: FormAction;
  notice?: string;
}) {
  const t = translator(language);
  return (
    <main className={`auth-page platform-${platform}`}>
      <header className="auth-top">
        <Brand platform={platform} language={language} />
        <LanguageButton language={language} changeLocale={changeLocale} />
      </header>
      <div className="auth-main">
        <section className="auth-panel">
          <span className="auth-panel-header">{t(platformLabels[platform])}</span>
          <h1>{t(["Sign in", "تسجيل الدخول"])}</h1>
          <p className="subtle">{t(["Use your Saudi Neon employee account.", "استخدم حساب موظف سعودي نيون."])}</p>
          {notice && <p className="message message-error" role="alert">{notice}</p>}
          <ActionForm action={action} language={language} submit={t(["Sign in", "دخول"])} className="sign-in-form">
            <label>{t(["Work email", "البريد الإلكتروني للعمل"])}
              <input name="email" autoComplete="username" type="email" maxLength={254} required dir="ltr" />
            </label>
            <label>{t(["Password", "كلمة المرور"])}
              <input name="password" autoComplete="current-password" type="password" maxLength={256} required dir="ltr" />
            </label>
          </ActionForm>
        </section>
      </div>
    </main>
  );
}

export function Workspace({ platform, language, username, changeLocale, signOut, children, location, returnTo, canCreate }: LocaleProps & {
  platform: Platform;
  username: string;
  signOut: SignOutAction;
  location?: string;
  canCreate?: boolean;
  children: ReactNode;
}) {
  const t = translator(language);
  const links = platform === "factory" ? [
    ["/", t(["Projects", "المشاريع"]), "projects"],
    ...(canCreate ? [["/#create", t(["New project", "مشروع جديد"]), "create"]] : []),
    ["/#stages", t(["Workflow stages", "مراحل العمل"]), "workflow"],
  ] : [
    ["/", t(["Permissions", "الصلاحيات"]), "permissions"],
    ["/#memberships", t(["Project membership", "عضوية المشروع"]), "projects"],
    ["/#audit", t(["Security activity", "النشاط الأمني"]), "audit"],
  ];
  return (
    <div className={`workspace platform-${platform}`}>
      <a href="#main-content" className="skip">{t(["Skip to content", "تخطَّ إلى المحتوى"])}</a>
      <aside className="rail">
        <Brand platform={platform} language={language} />
        <nav aria-label={t(["Main navigation", "التنقل الرئيسي"])}>
          {links.map(([href, label, kind], index) => (
            <Link key={href} href={href} className={index === 0 ? "nav-current" : ""}>
              <span className={`nav-mark mark-${kind}`} aria-hidden="true" />
              {label}
            </Link>
          ))}
        </nav>
      </aside>
      <div className="workspace-body">
        <header className="topbar">
          <div className="crumb">
            <span>{t(platformLabels[platform])}</span>
            {location && <span className="crumb-leaf"><span aria-hidden="true">/</span> {location}</span>}
          </div>
          <div className="topbar-actions">
            <LanguageButton language={language} changeLocale={changeLocale} returnTo={returnTo} />
            <div className="account">
              <span className="avatar" aria-hidden="true">{Array.from(username.trim())[0]?.toUpperCase() ?? "•"}</span>
              <bdi>{username}</bdi>
            </div>
            <form action={signOut}>
              <button type="submit" className="button button-signout">{t(["Sign out", "خروج"])}</button>
            </form>
          </div>
        </header>
        <main id="main-content" className="main-content">{children}</main>
      </div>
    </div>
  );
}

export function PageHeading({ title, detail, action }: { title: string; detail?: string; action?: ReactNode }) {
  return (
    <div className="page-heading">
      <div>
        <h1>{title}</h1>
        {detail && <p>{detail}</p>}
      </div>
      {action}
    </div>
  );
}

export function Failure({ language, message, link = "/" }: { language: Language; message: string; link?: string }) {
  const t = translator(language);
  return (
    <main className="failure-shell">
      <h1>{t(["Workspace unavailable", "مساحة العمل غير متاحة"])}</h1>
      <p role="alert">{message}</p>
      <Link href={link} className="button button-primary">{t(["Return to workspace", "العودة إلى مساحة العمل"])}</Link>
    </main>
  );
}
