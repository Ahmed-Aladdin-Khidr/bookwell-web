# Bookwell web

Separate React browser/PWA client for the Bookwell clinic platform. WordPress owns marketing content; this client owns authenticated clinic screens. The backend and SDK have independent repositories:

- https://github.com/Ahmed-Aladdin-Khidr/bookwell-api
- https://github.com/Ahmed-Aladdin-Khidr/bookwell-sdk
- https://github.com/Ahmed-Aladdin-Khidr/bookwell-app (native Flutter)
- https://github.com/Ahmed-Aladdin-Khidr/bookwell (WordPress marketing)

React account features: native browser forms for Google, email/password, signup, email verification and recovery, with EN/AR and a calm healthcare theme. Firebase uses session persistence. Verified users load an editable bilingual profile through the generated account API. The client is pinned to SDK commit `4b6aa2295df20695f57e1726ef166822cb63cd86`; it fetches a current token bound to the expected Firebase UID, uses only the HTTPS API origin, omits cookies, rejects redirects and bounds requests to 15 seconds. Profile data stays in component memory and in-flight requests are cancelled on unmount. The independent backend is not yet deployed, so production account persistence, clinic-domain screens, analytics acceptance, tutorials and free Cloudflare deployment remain incomplete. Do not call the old WordPress-rendered interface the completed React app. Keep the existing public site working until the new client passes actual account, booking, staff, queue, consultation and EN/AR mobile/desktop checks.

Use feature modules: auth, profile, clinics, staff, appointments, queue and consultations. Consume a reviewed pinned version of the generated TypeScript client. Do not copy server roles into client-authoritative permissions, collect input values in analytics, or cache patient records in a PWA worker.

## Local development

Use Node24, `npm ci`, `npm test`, `npm run build` and `npm run dev`. Copy `.env.example` to an ignored `.env.local` and supply only the existing Firebase public web configuration. Missing configuration shows an unavailable state; never supply a service-account key. No test emails are sent by the component tests. No production deployment is configured yet.

The intended static host must serve `/app/` and `/ar/app/`, send no-store/noindex headers and apply Firebase-compatible CSP. The `_headers` file is for compatible static hosting and is not a substitute for verifying actual deployed headers. The private app must exclude Clarity/session recording and never cache account or patient data.

Clinic setup uses the same pinned client and server-owned generic practitioner role. Signed-in accounts list their persisted clinic memberships and can create private workspaces with a name and IANA timezone. A stable request identifier is retained on uncertain failures to prevent duplicate creation; changing the request starts a new intent. New clinics remain outside the public directory. Staff and appointment screens remain pending, and production account activation is still gated.
