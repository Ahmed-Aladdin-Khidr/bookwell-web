# Bookwell web

Separate React browser/PWA client for the Bookwell clinic platform. WordPress owns marketing content; this client owns authenticated clinic screens. The backend and SDK have independent repositories:

- https://github.com/Ahmed-Aladdin-Khidr/bookwell-api
- https://github.com/Ahmed-Aladdin-Khidr/bookwell-sdk
- https://github.com/Ahmed-Aladdin-Khidr/bookwell-app (native Flutter)
- https://github.com/Ahmed-Aladdin-Khidr/bookwell (WordPress marketing)

Initial repository baseline only; React feature implementation and free Cloudflare deployment are pending. Do not call the old WordPress-rendered interface the completed React app. Keep the existing public site working until the new client passes actual account, booking, staff, queue, consultation and EN/AR mobile/desktop checks.

Use feature modules: auth, profile, clinics, staff, appointments, queue and consultations. Consume a reviewed pinned version of the generated TypeScript client. Do not copy server roles into client-authoritative permissions, collect input values in analytics, or cache patient records in a PWA worker.
