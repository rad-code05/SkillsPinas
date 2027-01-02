# Job posts, quotes and bookings (P.16 kickoff, 2027-01-02)

**Status: direction decided by the user on 2027-01-02** (section 11). Story **P.16** (#91), built first after the soft launch (P.11–P.15 keep their numbers). No code before the user approves the issue and the slice list (CLAUDE.md rules 6 and 7a).

Contents: 1 What we build · 2 Screens by role · 3 Rules · 4 Workflow charts · 5 Data model · 6 Row-level security · 7 Audit log and events · 8 Moderation and the Data Privacy Act · 9 Technologies · 10 Slices and dates · 11 The user's decisions

## 1. What we build

A user describes a problem once. Verified workers nearby with that skill see it and send a quote: a price, a day and a short message. The user compares the quotes and accepts one, which makes a booking. Either side marks it done, and the user can review the worker.

It adds a second way to hire next to the soft launch's "search, then message". It depends on P.3 and P.4 (verified workers), P.5 (centre points), P.6 (users), P.7 (messages) and P.8 (reviews).

**Not in it:** payments (the user pays the worker directly), a map, AI that fills in the post (P.12), drafts, a calendar, SMS.

## 2. Screens by role

The canvas drawings are from before the pivot, so each needs an update before its slice.

| Screen | Role | What it does | Change from the canvas |
|---|---|---|---|
| PostIssue | User | Skill, title, description, barangay, how soon, optional budget, how far to show it, up to 3 photos | Out: AI suggestions, map, "Save draft", province-wide posts, and the exact-address tick box. "Cleared workers" → "verified workers" |
| MyPosts | User | Own posts with status; one post's quotes side by side; Message, Accept, Cancel; the booking | Out: "seen by 14 workers" and the automatic address share |
| JobsNear | Worker | Open posts that match the worker's skills, nearest first; filters for skill and distance; newest or nearest | Out: map, barangay-only posts, posts the worker can't quote on |
| JobDetail | Worker | The full post, the quote form, own quote with Withdraw, Report | Out: poster's street ("Purok 4"), "mobile verified", other workers' price range |
| WorkerHome (P.5) | Worker | New: counts of jobs nearby, quotes waiting, bookings | New card |
| Messages (P.7) | Both | New: a booking card beside the thread (job, price, day, Mark done, Cancel) | The job panel removed at the pivot returns, smaller |
| Reported posts and quotes | Helpdesk, admin | Queue of reports; hide or restore a post with a reason | New tab beside HelpdeskReviews; to draw |

Visitors see no posts.

## 3. Rules

**Posts**
- Title 5–80 characters, description 20–1000, one skill, one barangay (default: the user's home barangay).
- How soon: today, this week, whenever. Budget: optional, whole pesos, a minimum and a maximum.
- Shown to workers within 5, 10, 15 or 25 km, measured between barangay centre points as in search.
- At most 5 new posts a day and 5 open at once per user.
- An open post expires after 14 days.
- A post hidden by the helpdesk can't be copied with "Post again".
- A post can't be edited once it has a quote, so nobody quotes on something that changes later. The user cancels it and posts again.

**Quotes**
- Price in whole pesos, "includes parts" yes or no, a day, morning or afternoon, and a message up to 500 characters.
- One live quote per worker and post. To change it, withdraw it and send another.
- At most 10 live quotes per post and 30 quotes a day per worker.
- Only the poster sees a quote. Other workers see how many there are, never the prices or names, so workers don't undercut each other.
- A quote is the only way a worker can write to a user first. The user can answer with Message, which opens the normal P.7 conversation.

**Bookings**
- Accepting a quote makes the booking and declines the other quotes, in one database transaction. Two accepts at once can't both succeed.
- Either side can mark the booking done, from the agreed day on, and the other side gets an email. Without the date check, two people could book and review within a minute. No money passes through the app, so a two-sided confirmation would add a step without protecting anyone.
- Either side can cancel with a reason code. The post then closes, and "Post again" copies it into a new one.
- If nobody taps Done or Cancel, the booking ends by itself 14 days after the agreed day, with the status `ended`. That doesn't open a review; the normal P.8 rule still can.
- There is no address field. The user gives the address in the conversation after booking, so it is kept as message text under P.7's rules.

**Links to Messages and Reviews**
- Accepting a quote opens the pair's conversation if there isn't one. There is still one conversation per pair.
- P.8 lets a user review a worker who replied to them. A booking marked done also counts. It stays one review per pair.
- A block hides each person's posts and quotes from the other, withdraws live quotes between them and cancels an active booking (reason: blocked). It must work before any conversation exists, so P.7's `blocked_by` on `conversations` isn't enough: P.16.2 adds a `user_blocks` table, or P.7 starts with one (follow-up).
- Suspending a worker withdraws their live quotes, cancels their bookings (reason: suspended) and emails those users.
- Deleting an account cancels its bookings, emails the other side and closes its posts and quotes. Photos are removed through the Storage API, because SQL can't delete files.

**Emails** (never the description, message or price)
- User: new quotes, at most one an hour per post; booking cancelled.
- Worker: quote accepted; booking cancelled.
- The other side: booking marked done.
- No email to workers for each new post. A daily summary can come later.

## 4. Workflow charts

### Hand-offs between roles

```mermaid
sequenceDiagram
  actor U as User
  participant App as SkillsPinas
  actor W as Verified worker
  actor HD as Helpdesk
  U->>App: PostIssue: skill, description, barangay, distance, photos
  App->>App: Check for phone numbers, emails, links; remove photo location data
  App->>W: JobsNear: open posts with a matching skill, in range
  W->>App: JobDetail: quote (price, day, message)
  App->>U: Email "You have a new quote"
  U->>App: MyPosts: compare quotes
  opt Ask first
    U->>W: Message (P.7 conversation)
    W->>U: Reply
  end
  U->>App: Accept one quote
  App->>App: Booking made, other quotes declined (one transaction)
  App->>W: Email "Your quote was accepted"
  U->>W: Address, in the conversation
  alt Work finished
    U->>App: Mark done (or the worker does)
    U->>App: Review (P.8)
  else Plans change
    W->>App: Cancel with a reason (or the user does)
    App->>U: Email "Booking cancelled"
  end
  opt Something is wrong with a post
    W->>App: Report the post
    App->>HD: Reported posts
    HD->>App: Hide or restore with a reason (logged)
  end
```

### Screens and data

```mermaid
flowchart LR
  PI[PostIssue] --> P[(job_posts)]
  PI --> PH[(job_post_photos)]
  P & PH --> JN[JobsNear] --> JD[JobDetail]
  JD --> Q[(job_quotes)]
  Q --> MP[MyPosts]
  MP -->|accept| B[(bookings)]
  B --> MS[Messages: booking card]
  B --> WH[WorkerHome]
  B -->|done| RV[ReviewForm, P.8]
  JD -->|report| R[(job_post_reports)] --> HR[Reported posts: helpdesk]
```

### States

```mermaid
stateDiagram-v2
  state "Post" as post {
    [*] --> open
    open --> booked: quote accepted
    open --> cancelled: user cancels
    open --> expired: 14 days
    open --> hidden: helpdesk hides
    hidden --> open: restored before the 14 days end
    hidden --> expired: 14 days
    hidden --> cancelled: user cancels
    booked --> closed: booking done, cancelled or ended
  }
  state "Booking" as booking {
    [*] --> agreed
    agreed --> done: either side, from the agreed day
    agreed --> called_off: either side, block, suspension or deletion
    agreed --> ended: 14 days after the agreed day
  }
```

`called_off` is stored as `cancelled`. A quote is `sent`, then `accepted`, `declined`, `withdrawn` or `closed`.

| When | What happens to the rest |
|---|---|
| A post is cancelled or expires | Its `sent` quotes become `closed` |
| A post is hidden | No new quotes and no accept. Live quotes wait, and work again if it is restored |
| A booked post is reported | It can't be hidden, because only the two people still see it. The helpdesk can suspend the worker; the admin can disable the user |
| A post passes `expires_at` before the daily job runs | Policies and functions check `expires_at` too, so it already counts as expired |
| Two things happen at once (accept, withdraw, edit, hide, suspend) | Each function locks the post row first, then checks again that the post is open, the worker is active and there is no block |

## 5. Data model

| Table | Columns (main) | Notes |
|---|---|---|
| `job_posts` | `id`, `user_id`, `skill_slug`, `title`, `description`, `barangay_id`, `radius_km`, `urgency`, `budget_min`, `budget_max`, `status`, `expires_at`, `hidden_reason` (code), `moderated_by`, `moderated_at`, `quote_count`, `created_at`, `closed_at` | `quote_count` is kept by the quote functions, so workers see a number without reading others' quotes. Distance uses the barangay's centre point; no coordinates of its own |
| `job_post_photos` | `id`, `post_id`, `storage_path`, `content_type`, `bytes`, `position` | Private bucket, at most 3 per post; only re-encoded copies (section 8) |
| `job_quotes` | `id`, `post_id`, `worker_id`, `price_php`, `includes_parts`, `visit_on`, `visit_part` (`morning`, `afternoon`), `message`, `status`, `created_at` | Partial unique index: one `sent` or `accepted` quote per post and worker |
| `bookings` | `id`, `post_id`, `quote_id`, `user_id`, `worker_id`, `price_php`, `visit_on`, `visit_part`, `status`, `done_by`, `done_at`, `cancelled_by`, `cancel_reason` (code), `cancelled_at` | Unique per post; price and day copied at accept, so they can't change |
| `job_reports` | `post_id` or `quote_id` (exactly one), `reported_by`, `reason` (code), `created_at`, `handled_by`, `handled_at` | Workers report posts, users report quotes; one report per person and item |

**Every write goes through a `security definer` function.** The tables grant no insert, update or delete, because anyone can call the database directly with their own token and skip checks made in the app.

| Who | Functions |
|---|---|
| User | `create_job_post`, `edit_job_post`, `cancel_job_post`, `accept_quote` |
| Worker | `send_quote`, `withdraw_quote` |
| Either side | `finish_booking`, `cancel_booking`, `report_job_item` |
| Staff | `hide_job_post`, `restore_job_post`, `staff_read_quote`, `staff_read_job_post` |

Each one checks the role, the daily and open limits and the text rules in SQL. `find_jobs` returns only the columns a worker may see.

## 6. Row-level security

Reads only; writes are in section 5.

| Table | Visitor | User | Worker | Helpdesk and admin |
|---|---|---|---|---|
| `job_posts` | — | own | open posts they can quote on; posts where they have a `sent` or `accepted` quote | open, hidden and reported posts; others through `staff_read_job_post()` (logged) |
| `job_post_photos` + storage | — | own | the same posts | the same posts |
| `job_quotes` | — | on own posts | own | a reported quote only, through `staff_read_quote()` (logged) |
| `bookings` | — | own | own | no policy; status through a function |
| `job_reports` | — | — | — | read, handle |

- **What a worker can quote on:** they are active and verified with a matching skill and in range, the post is open and not past `expires_at`, and neither has blocked the other.
- **After quoting:** access ends at once when the quote is withdrawn, declined or closed, when the post is hidden, when either blocks the other, or when the worker is suspended. The worker then sees only their own quote.
- **Policies use definer helpers** (`app.can_see_job_post(id)`, `app.owns_job_post(id)`), shared by the post, photo and storage policies. Policies that read each other's tables directly fail in Postgres with "infinite recursion".
- **Columns:** RLS hides rows, not columns. Column grants leave out the poster's id, `hidden_reason` and the moderation columns; the poster's public name (first name and last initial) comes from `find_jobs`.
- Every policy and function gets pgTAP tests per role, including direct writes that must fail.

## 7. Audit log and events

- **Audited** with `app.audit_row()`: `job_posts`, `bookings`, `job_reports`. Values are kept only for the row id, status and reason codes. Everything else, including user, worker, barangay and visit day, is logged by field name only. Otherwise a log that is never deleted would keep who hired whom after the booking itself is gone.
- **Named actions:** `job_post_hidden`, `job_post_restored`, `job_post_opened`, `job_quote_opened`.
- **Not audited:** `job_quotes`, for the same reason as messages.
- The log still records who acted (`actor_user_id`); the lawyer's retention question covers this.
- **Events for Reports:** `job_posted`, `quote_sent`, `quote_accepted`, `booking_done`, `booking_cancelled`, by barangay and skill. The migration adds them to `events_kind_check`.

## 8. Moderation and the Data Privacy Act

- **Who sees a post:** verified workers in range, signed in. Never visitors or search engines. A public list of homes that need repairs, with photos, would be a security risk for the people posting.
- **Before posting:** Philippine phone numbers, emails and links in the title, description or quote message are refused with a clear message. A hint says "Don't write your address here". Software can't reliably detect an address, so reports cover the rest.
- **Photos:** JPG or PNG, checked by their first bytes, then re-encoded on our server, which removes the GPS location phones save in photos. A hint asks for no faces or documents.
  - **To decide before P.16.5:** P.3's uploads go straight from the browser to storage with the user's own token, so a user could skip the re-encoding. The original must land in a place only its owner can read, and only our server may publish the clean copy. That needs a server credential, which the app doesn't have today.
- **After posting:** workers report a post, and users report a quote (personal data, scam, offensive, not a job). The helpdesk hides or restores it with a reason code, and the poster sees the reason. Nothing waits for approval before going live, because that would delay urgent jobs and load the helpdesk.
- **People who keep posting abuse:** the admin disables the account (`users.status`), which also closes its posts. The helpdesk can suspend workers only.
- **Retention (proposed):** photos deleted 30 days after the post closes; posts, quotes and bookings kept 12 months after closing, then deleted.
- **Safety text** on PostIssue and the booking card: "Pay the worker directly, and never before the work starts."

**For the lawyer, added to the list in `docs/open-questions.md`:**
1. Does arranging bookings, without handling money, bring us under rules for online marketplaces (e.g. the Internet Transactions Act, RA 11967), and must we register?
2. What must the Terms say about who is responsible for bad work, damage, injury or a no-show?
3. An address typed in chat is kept with the messages, and the audit log keeps who acted on a booking: what must the Privacy Notice say?
4. Photos of people's homes: is the Privacy Notice enough, and is the retention above acceptable?

## 9. Technologies

No new service. Versions and APIs are checked in Context7 and npm at the start of the slice that uses them.

| Need | Choice |
|---|---|
| Distance | PostGIS centre points and the P.6 search pattern |
| Photo upload | P.3's signed-upload pipeline, in a second private bucket |
| Photo re-encoding | `sharp`, to check first: version, size and behaviour on Vercel. It would be a new direct dependency, so it needs the user's OK |
| Emails | `EmailSender` with new templates |
| Expiry and retention | The daily cleanup job |

## 10. Slices and dates

| Slice | Contents |
|---|---|
| P.16.0 | PostIssue and MyPosts without quotes: post, text checks, cancel, expiry |
| P.16.1 | JobsNear and JobDetail: who sees what, distance, filters |
| P.16.2 | Quotes: send, withdraw, compare, email |
| P.16.3 | Accept and booking: done, cancel, booking card in Messages, review link |
| P.16.4 | Reports and moderation: helpdesk queue, hide and restore |
| P.16.5 | Photos |

**6 slices.** The first four show the whole flow in a demo. Slices 4 and 5 are needed before the public launch. Blocks and the full end states come with the slice that first needs them.

| | (a) Before the soft launch | (b) Right after it |
|---|---|---|
| Work left from 3 January | 21 + 6 = 27 slices | 21, then 6 |
| Room to 18 January | about 17.6 | about 17.6 |
| Soft launch | about 27 January with no cuts; about 24 January if 3 to 4 slices are cut | 19 January if 3 to 4 slices are cut on 12 January |
| For 29 January | In the demo, tested for two to five days | In the demo if the soft launch holds its date |

**Chosen: (b).**
- This story needs verified workers, centre points, messages and reviews. It can't start before about 17 January in either option, so (a) only delays the launch; it doesn't bring the feature earlier.
- (a) puts the soft launch just before the presentation, with little time to fix what testers find.
- Testers on the 19th try the base (sign-up, verification, messages) that bookings are built on.

**The risk in (b):** 20–28 January has room for about 10 slices with no days off. This story takes 6, and the 3 to 4 slices cut on 12 January want the same days, as do fixes from testers. So slices 0–3 come first, then whichever matters more on the day. Two of the possible cuts are parts this story builds on: message reports (cut 3) and the helpdesk's suspend button (cut 5). If they are cut, they come back before P.16.4. If the soft launch slips, the presentation shows part of this story from the canvas.

## 11. The user's decisions (2027-01-02)

The user accepted all five recommendations:
1. **When:** (b), right after the soft launch.
2. **Who sees posts:** verified workers in range, never visitors.
3. **Address:** the user gives it in the conversation after booking. There is no address field.
4. **Photos:** in the story, as the last slice.
5. **Done:** either side can mark a booking done.

The rest of this file was part of the same draft. Its criteria are in the story's GitHub issue, which the user approves before any code.
