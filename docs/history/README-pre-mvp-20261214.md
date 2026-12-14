# Historical implementation snapshot — superseded14December2026

This is the pre-launch README preserved for technical history. Its prototype, disabled-production, pending-feature and old-domain statements are historical, not current setup or release status. Use the repository root README and current source/configuration.

# Bookwell web

Separate React browser/PWA client for the Bookwell clinic platform. WordPress owns marketing content; this client owns authenticated clinic screens. The backend and SDK have independent repositories:

- https://github.com/Ahmed-Aladdin-Khidr/bookwell-api
- https://github.com/Ahmed-Aladdin-Khidr/bookwell-sdk
- https://github.com/Ahmed-Aladdin-Khidr/bookwell-app (native Flutter)
- https://github.com/Ahmed-Aladdin-Khidr/bookwell (WordPress marketing)

React account features: native browser forms for Google, email/password, signup, email verification and recovery, with EN/AR and a calm healthcare theme. Firebase uses session persistence. Verified users load an editable bilingual profile through the generated account API. The client is pinned to SDK commit `36c201cd7d842c823f42b9bf2b855f3e2ccae94b`; it fetches a current token bound to the expected Firebase UID, uses only the HTTPS API origin, omits cookies, rejects redirects and bounds requests to 15 seconds. Profile data stays in component memory and in-flight requests are cancelled on unmount. The independent API is deployed on free Cloudflare Workers/D1; production account writes remain disabled pending identity-liveness and migration acceptance. Free React hosting/PWA deployment and complete per-platform analytics/tutorial acceptance remain incomplete. Do not call the old WordPress-rendered interface the completed React app. Keep the existing public site working until the new client passes actual account, booking, staff, queue, consultation and EN/AR mobile/desktop checks.

Use feature modules: auth, profile, clinics, staff, appointments, queue and consultations. Consume a reviewed pinned version of the generated TypeScript client. Do not copy server roles into client-authoritative permissions, collect input values in analytics, or cache patient records in a PWA worker.

## Local development

Use Node24, `npm ci`, `npm test`, `npm run build` and `npm run dev`. Copy `.env.example` to an ignored `.env.local` and supply only the existing Firebase public web configuration. Missing configuration shows an unavailable state; never supply a service-account key. No test emails are sent by the component tests. No production deployment is configured yet.

The intended static host must serve `/app/` and `/ar/app/`, send no-store/noindex headers and apply Firebase-compatible CSP. The `_headers` file is for compatible static hosting and is not a substitute for verifying actual deployed headers. The private app must exclude Clarity/session recording and never cache account or patient data.

Clinic setup uses the same pinned client and server-owned generic practitioner role. Signed-in accounts list their persisted clinic memberships and can create private workspaces with a name and IANA timezone. A stable request identifier is retained on uncertain failures to prevent duplicate creation; changing the request starts a new intent. New clinics remain outside the public directory. Owner team management and recipient invitation review/join are implemented. Appointment workflows and production account activation remain gated.

## Engagement analytics

The shared 0.6 contract backs a bounded memory-only browser collector. It measures categorical screen visits, directory loads/filtering/pagination, and owner publication/private-save/withdrawal attempts, outcomes and durations. No routes, IDs, clinic details, entered filter/form values, emails or raw exceptions enter the payload. Random sessions rotate after30minutes idle and are never persisted. DNT, GPC and an EN/AR Usage privacy control disable collection; storage failure fails closed. Delivery omits cookies and bearer tokens, rejects redirects, and cannot block product flows. Clarity is excluded from this private app.

This initial instrumentation is not the completed analytics launch gate: booking/queue/video, native emitters and received-event evidence for each deployed platform are still required. Public profile metadata/SEO and actual hosted PWA checks also remain.

Account/team engagement adds Google/email/sign-up/recovery/verification/sign-out outcomes, profile/clinic mutations, staff invitation/removal/revocation and recipient review/acceptance. Gateway wrappers preserve arguments/results/errors while measuring fixed categories only. Deliberate request cancellation is not an app error; unfinished actions emit one abandonment on page exit. Unexpected application error callbacks discard browser event details. Loading identities do not count as visible sign-in screens, and clinic creation counts a screen only when its form opens. Actual Firebase configuration, email delivery and production account migration remain separate acceptance gates.

## Clinic availability

Public clinic profiles load upcoming appointment times only when their availability section is opened. Private workspaces expose owner/practitioner slot creation and withdrawal, while receptionists have a read-only clinic view. Owner practitioner choices are loaded separately so a team-list failure does not block the availability list or the owner's own form. Public clinician labels start empty and require fresh consent after edits; private account names are never copied into them. Stable request IDs survive uncertain save failures, and cancellation needs explicit confirmation.

Scheduling interprets a clock time in the clinic's IANA zone, independently of the browser zone. A pinned [Temporal polyfill](https://github.com/js-temporal/temporal-polyfill) identifies nonexistent times and asks for an explicit UTC-offset choice when a clock time repeats. Displayed instants include offsets. This larger form dependency is loaded only when staff open scheduling. Public pagination and read failures retain clear retry/refresh actions; requests are cancelled when the workspace closes.

Availability metrics use fixed shared categories only. Actual hosted client/account acceptance, patient booking, check-in, live queue, video and native scheduling screens remain unfinished; this source feature does not enable production account writes.

## Signed-in workspace

Verified accounts use a full-width workspace with clinic work first, instead of the sign-in marketing column and narrow authentication card. Account settings open on demand from workspace navigation or their summary, retain entered values when switching language, and disappear on sign-out. Email verification remains a separate gated screen. The browser title and skip link reflect the current state. This layout change does not activate production account writes or complete the booking/queue workflows.

## Patient appointments

Public times link to a short-lived booking selection containing only validated public clinic/slot identifiers. The fragment is removed before authentication or analytics starts. Verified patients load their account and recheck the exact slot using a bearer-free endpoint before confirming. Contact-sharing consent starts unchecked and resets after profile edits; the server derives patient identity and booking status. Profile updates precede booking, and a stable request ID survives uncertain responses. A cancelled replay is clearly labelled rather than presented as a new reservation.

My appointments offers bounded pagination, retained history, retry/refresh and explicit cancellation confirmation. Only eligible scheduled/check-in appointments expose cancellation. Component state stays in memory, requests abort on unmount/account changes, and no patient details, public selection IDs or raw errors enter analytics. EN/AR screens preserve drafts across language changes.

Validation includes consent, retry/idempotency, profile sequencing, late response cancellation, status rendering, pagination recovery and public/private transport separation. Full hosted account acceptance, reception arrival/check-in, queue, notifications, video and final deployed analytics gates remain before launch.

## Patient arrival

On the booked clinic's local day, eligible physical appointments offer an explicit “I'm at the clinic” confirmation. The API receives only confirmPresent=true on the patient's owned route and retains the first timestamp. The UI keeps the appointment scheduled and explains that reception must confirm check-in. Video, cancelled, already requested/checked-in and unassigned-practitioner appointments do not offer physical arrival. Removed clinician assignments instead show a handover/contact explanation. Failed requests retain confirmation for retry, and a concurrent cancellation is never labelled arrived.

Arrival uses the shared categorical request_arrival analytics action; entered/contact/appointment details stay out of telemetry. Reception's staff schedule/check-in interface is separate pending work. Backend account activation and final hosted analytics acceptance remain gated.

## Reception schedule and check-in

Staff can open a separate clinic appointments panel without loading its calendar UI until needed. It shows the clinic-local selected day, uses real UTC day boundaries across DST, and supports bounded pagination, refresh and retry. Owners/receptionists may verify physical presence and confirm check-in; practitioners have a read-only assigned schedule, while patient memberships do not load this private interface. Staff contact details remain separate from public/patient projections.

Confirmation requires an unchecked presence control and a successful server result. Changed/completed records are not labelled newly checked in. Authorization loss clears contact rows, changing the day/role hides old rows before new responses arrive, and disposal aborts pending reads/check-in. Categorical confirm_arrival events exclude patient/clinic details and raw provider errors. Real provider/account activation and full deployed analytics gates remain pending.

## Platform stakeholder interface

`/app/platform/` (English) and `/ar/app/platform/` (Arabic; local Vite `/app/ar/platform/`) open a separate verified-sign-in administration workspace. It does not depend on creating an ordinary clinic account/session. The backend allowlist is the authority; clinic ownership and knowing the URL grant no access. Normal patient navigation does not show administration controls.

The EN/AR panel shows aggregate operations, bounded clinic listings and moderation history. Pausing/resuming needs categorical review and confirmation; uncertain retries retain the same request ID, conflicts discard stale data, permission loss clears private results and identity changes abort pending work. Successful moderation reloads current state rather than trusting a replayed historic response. Data is memory-only; categorical analytics exclude clinic/actor/request identifiers. Backend activation and free React hosting remain separate launch gates.

Appointment action analytics follow the returned business state, not HTTP200 alone. Booking counts active booked/checked-in/in-consultation records as success; cancelled/completed/missed replays conflict. Arrival and check-in require physical clinic state plus the relevant persisted timestamp; cancellation succeeds only when the returned status is cancelled. Changed records remain visible with accurate feedback. Auth/directory language switches emit fixed action/screen categories only; destinations, filter values and entered details are excluded. Existing privacy epochs still suppress late outcomes after opt-out.

Video inbox updates use shared contract0.13: the assigned clinician sees a call request, and the patient sees admission readiness. Both English and Arabic labels are supported. Delivery never marks an update read or starts media; current appointment/video access is reauthorized after an explicit navigation action. The backend must retain recipient/role checks. This client support does not itself enable push, on-demand calls or production account writes.

Video confirmation captures the currently displayed session/epoch/state. A delayed load effect must not dismiss confirmation for that same context; an actual epoch change or revoked identity still invalidates it. The regression test clicks at the load commit before passive effects, reproduces the original failure, and verifies that no admission or media access occurs without final consent.
