import { LogoMark } from "@/components/brand/LogoMark";

/**
 * The full logo above the sign-in hero (from 1024 px). A server component, passed to
 * the client sign-in screens as their `logo` slot, so its SVG (about 4 KB) is sent
 * once in the HTML and never in the browser bundle (2.2.4 review).
 */
export function SignInLogo() {
  return <LogoMark className="mb-2 hidden h-auto w-24 lg:block" />;
}
