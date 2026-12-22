import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { SignInFlow } from "@/components/auth/SignInFlow";
import { SignInLogo } from "@/components/auth/SignInLogo";
import { SkyShell } from "@/components/SkyShell";
import { checkJoinCode, claimJoin } from "../join/actions";
import { checkSignInAccount, signInDestination } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("SignIn");
  return { title: t("metaTitle") };
}

// The general sign-in (canvas Auth, email and password only; slice 2.2.3): the same
// flow as the admin sign-in, for captains so far. A captain coming back later
// finishes the join or sees My application; one whose account never claimed its
// invite enters the code once. "Forgot?" opens the password reset
// (`/sign-in/recover`, slice 2.2.6).
export default async function SignInPage({ searchParams }: PageProps<"/[locale]/sign-in">) {
  const { reason } = await searchParams;
  const locale = await getLocale();
  // Messages that survive a language switch.
  const keptReason = reason === "authenticator-set-up" || reason === "expired" ? reason : null;
  return (
    <SkyShell languageHref={{ pathname: "/sign-in", query: keptReason ? { reason: keptReason } : {} }}>
      <SignInFlow
        logo={<SignInLogo />}
        texts="SignIn"
        loginPath="/sign-in"
        notAllowed={reason === "not-allowed"}
        expired={reason === "expired"}
        authenticatorSetUp={reason === "authenticator-set-up"}
        recoverHref={{ pathname: "/sign-in/recover", query: {} }}
        checkAccount={checkSignInAccount}
        destination={signInDestination.bind(null, locale)}
        invite={{ checkCode: checkJoinCode, claim: claimJoin }}
      />
    </SkyShell>
  );
}
