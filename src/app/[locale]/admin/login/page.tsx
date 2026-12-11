import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AdminSignIn } from "@/components/auth/AdminSignIn";
import { SkyShell } from "@/components/SkyShell";
import { checkAdminAccount } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("AdminLogin");
  return { title: t("metaTitle") };
}

export default async function AdminLoginPage({ searchParams }: PageProps<"/[locale]/admin/login">) {
  const { reason } = await searchParams;
  return (
    <SkyShell languageHref="/admin/login">
      <AdminSignIn notAllowed={reason === "not-allowed"} checkAdminAccount={checkAdminAccount} />
    </SkyShell>
  );
}
