import { unstable_rethrow } from "next/navigation";
import { redirect } from "@/i18n/navigation";
import { hasLocale } from "next-intl";
import { routing } from "@/i18n/routing";
import {
  barangayIdParam,
  openProofDocument,
  proofFileName,
  proofKindParam,
  supabaseAdminApplications,
} from "@/server/admin/applications";
import { currentUserDb, requireRole } from "@/server/auth";

// One proof document for an admin (slice 2.3.1; decision 2026-12-29): our server reads
// it through a 5-minute signed URL, checks the first bytes and streams it with the
// checked type. Opened in a new tab from the application screen, never embedded.
// Never cached; the address holds ids only, so request logs carry no personal data.
const PRIVATE = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow" };

export async function GET(_request: Request, ctx: RouteContext<"/[locale]/admin/barangays/[barangayId]/documents/[kind]">) {
  const { locale: asked, barangayId, kind: kindParam } = await ctx.params;
  const locale = hasLocale(routing.locales, asked) ? asked : routing.defaultLocale;
  await requireRole("admin");

  const id = barangayIdParam(barangayId);
  const kind = proofKindParam(kindParam);
  if (!id || !kind) return new Response(null, { status: 404, headers: PRIVATE });

  let result: Awaited<ReturnType<typeof openProofDocument>>;
  try {
    const db = await currentUserDb();
    result = db ? await openProofDocument(supabaseAdminApplications(db), id, kind) : { kind: "failed" };
  } catch (err) {
    unstable_rethrow(err);
    console.error("admin application: file route failed", { kind });
    result = { kind: "failed" };
  }

  if (result.kind === "ok") {
    return new Response(result.body, {
      headers: {
        ...PRIVATE,
        "Content-Type": result.type,
        "Content-Disposition": `inline; filename="${proofFileName(kind, result.type)}"`,
      },
    });
  }
  // Back to the application screen, which says what went wrong in the admin's language.
  const problem = result.kind === "not-found" ? "missing" : result.kind === "mismatch" ? "mismatch" : "failed";
  redirect({ href: { pathname: `/admin/barangays/${id}`, query: { file: kind, problem } }, locale });
}

