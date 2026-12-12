# Bookwell web

Separate React browser/PWA client for the Bookwell clinic platform. WordPress owns marketing content; this client owns authenticated clinic screens. The backend and SDK have independent repositories:

- https://github.com/Ahmed-Aladdin-Khidr/bookwell-api
- https://github.com/Ahmed-Aladdin-Khidr/bookwell-sdk
- https://github.com/Ahmed-Aladdin-Khidr/bookwell-app (native Flutter)
- https://github.com/Ahmed-Aladdin-Khidr/bookwell (WordPress marketing)

React authentication feature in progress: native browser forms for Google, email/password, signup, email verification and recovery, with EN/AR and a calm healthcare theme. Firebase uses session persistence. The signed-in workspace remains an explicit pending-connection screen; account/domain API integration, analytics acceptance, tutorials and free Cloudflare deployment are not complete. Do not call the old WordPress-rendered interface the completed React app. Keep the existing public site working until the new client passes actual account, booking, staff, queue, consultation and EN/AR mobile/desktop checks.

Use feature modules: auth, profile, clinics, staff, appointments, queue and consultations. Consume a reviewed pinned version of the generated TypeScript client. Do not copy server roles into client-authoritative permissions, collect input values in analytics, or cache patient records in a PWA worker.

## Local development

Use Node24, `npm ci`, `npm test`, `npm run build` and `npm run dev`. Copy `.env.example` to an ignored `.env.local` and supply only the existing Firebase public web configuration. Missing configuration shows an unavailable state; never supply a service-account key. No test emails are sent by the component tests. No production deployment is configured yet.

The intended static host must serve `/app/` and `/ar/app/`, send no-store/noindex headers and apply Firebase-compatible CSP. The `_headers` file is for compatible static hosting and is not a substitute for verifying actual deployed headers. The private app must exclude Clarity/session recording and never cache account or patient data.
