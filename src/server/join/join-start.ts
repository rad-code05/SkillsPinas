import type { Applicant, SessionState } from "@/server/auth/service";
import type { ApplicationView } from "./application";

// Where a captain picks up the join (story 2.2, slice 2.2.3). The join page and the
// general sign-in ask here, so a captain who comes back later (another day, another
// phone, after a reload) lands on the right step. Pure apart from its dependencies.

export type StartDeps = {
  sessionState: () => Promise<SessionState>;
  applicant: () => Promise<Applicant | null>;
  /** The applicant's application with each document's state, or null. */
  readApplication: (userId: string) => Promise<ApplicationView | null>;
};

/** What the join page shows first. */
export type JoinStart =
  /** Not signed in: the invite code. */
  | { kind: "visitor" }
  /** Signed in, but 2-step isn't finished (a reload during setup): finish it on the sign-in page. */
  | { kind: "finish-setup" }
  /** An unfinished application: straight to the documents, each with its state. */
  | { kind: "documents"; application: ApplicationView }
  /** Already sent (or returned, rejected): My application. */
  | { kind: "sent" }
  /** Signed in as someone who isn't a captain applicant (e.g. an admin testing an invite). */
  | { kind: "other-account" };

export async function joinStart(deps: StartDeps): Promise<JoinStart> {
  const state = await deps.sessionState();
  if (state === "none") return { kind: "visitor" };
  if (state !== "verified") return { kind: "finish-setup" };
  const applicant = await deps.applicant();
  if (!applicant) return { kind: "other-account" };
  if (applicant.applicationStatus !== "unfinished") return { kind: "sent" };
  const application = await deps.readApplication(applicant.id);
  // No open application any more (activated between the two reads, from story 2.3):
  // the activated captain's start comes with 2.3 (docs/follow-ups.md).
  if (!application) return { kind: "other-account" };
  return application.status === "unfinished" ? { kind: "documents", application } : { kind: "sent" };
}

/** After a finished sign-in on the general page: where to go. */
export type Destination =
  | { kind: "go"; path: "/join" | "/captain/application" }
  /** Signed in without a second factor (the authenticator was just set up): once more with a code. */
  | { kind: "sign-in-again" }
  /** Not a captain applicant: the page signs out and says so. */
  | { kind: "refused" }
  | { kind: "signed-out" };

export async function applicantDestination(deps: Omit<StartDeps, "readApplication">): Promise<Destination> {
  const state = await deps.sessionState();
  if (state === "none") return { kind: "signed-out" };
  if (state !== "verified") return { kind: "sign-in-again" };
  const applicant = await deps.applicant();
  if (!applicant) return { kind: "refused" };
  return { kind: "go", path: applicant.applicationStatus === "unfinished" ? "/join" : "/captain/application" };
}
