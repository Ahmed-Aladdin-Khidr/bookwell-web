# Installable web app

The React platform has its own stable manifest ID, standalone launch, shared Bookwell192/512px icons and essential service-worker registration. English/Arabic installation help stays collapsed and is hidden in standalone mode. A browser prompt runs only after explicit user action. iPhone/iPad users use Share → Add to Home Screen; this is the free public iPhone route, not native store publication.

Offline support is deliberately limited to a reviewed generic bilingual reconnect screen and the public logo. The worker does not cache authenticated HTML, JS app responses, API responses, appointments, tokens, contact details or profile data. It intercepts neither cross-origin requests nor POST requests. It removes only its own obsolete public-cache versions and never clears Firebase/account storage. No notification permission, push subscription or analytics is started by installation.

Validation: full React tests, type/build/format/brand checks; real Pages runtime validates manifest routing,192/512pixel PNG dimensions, service-worker MIME/scope/no-store headers and bilingual app deep links. Behavioral tests exercise online private navigation without caching, generic offline fallback and scoped cache cleanup. Final exact-source browser installability/offline/mobile evidence and deployed iPhone PWA acceptance remain release gates.

Source: https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Making_PWAs_installable (checked13December2026). Installation UI and capabilities vary by browser. No offline clinical workflow is promised.
