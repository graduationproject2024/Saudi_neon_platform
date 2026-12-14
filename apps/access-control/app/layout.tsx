import type { Metadata } from "next";
import type { ReactNode } from "react";
import "../../../packages/web/theme.css";
import { languageFor } from "../../../packages/web/server";

export const metadata: Metadata = {
  title: "Access Control Center | Saudi Neon",
  robots: { index: false, follow: false },
};

export default async function Layout({ children }: { children: ReactNode }) {
  const language = await languageFor("access");
  return <html lang={language} dir={language === "ar" ? "rtl" : "ltr"}><body>{children}</body></html>;
}
