# Optional clinician Calendly settings

Depends on SDK merge `1df0d9555e75b18211de4b1d6cec4599770ce882` and API PR32 (0.14.0). This feature is independently reviewable and does not enable production account or Calendly switches.

Clinicians may connect their own account, explicitly finish consent after returning and explicitly confirm a version-bound disconnect. Owner-only/reception roles do not receive this panel. The minimum identity scope does not create calendar bookings or transfer patient details. Failed operations clear provider details and require a new status read; abort/context guards discard late responses. The browser's temporary return preference stores only current UID and clinic ID, then checks fresh membership before reopening settings.

Generated transport opts into cookie credentials only on the fixed API begin/complete POST routes; other calls omit cookies. Provider navigation requires the exact HTTPS authorization host, callback, S256, state and identity-only scope. Analytics emits categorical screen/action/outcome values, never provider URLs, email or clinic IDs. The existing analytics preference remains authoritative.

Local verification: 208 tests, type check, production build, shared branding and formatting passed. Focused tests cover consent, versioned confirmation, late responses/account changes, failed mutation recovery, UID transport, credential boundaries, malicious redirects, temporary return context and role visibility. Browser viewport evidence is recorded separately after committing source. These checks use synthetic data and are not real Calendly/Firebase acceptance or all-platform launch evidence.

Still required: personal sandbox credential provisioning, real OAuth/provider acceptance, Arabic route restoration after the fixed callback, native settings, optional calendar booking synchronization, production activation and platform analytics release gates. Current WordPress service stays available during cutover.
