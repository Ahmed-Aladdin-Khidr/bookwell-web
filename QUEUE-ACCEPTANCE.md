# Live clinic queue acceptance

Uses generated SDK0.10.2. Public queue totals are bearer-free and never expose patient details. Private own positions and staff presence use current identity tokens. Staff distinguishes unverified arrival requests from confirmed physical waiting; only the assigned clinician sees start/complete controls. Owner visibility alone does not grant clinical authority. Explicit presence/clinical confirmations are required. Server-returned business state determines telemetry outcome; changed retries are conflicts.

Queue state is memory-only. Polling runs every15seconds in foreground, never overlaps, pauses/aborts when hidden and refreshes on return. Transient failures retain clearly marked stale data with bounded backoff.401/403 clears private rows and stops polling. Terminal own appointments stop automatic polling. UID/clinic/role changes discard pending responses. Staff pagination refetches each requested window from the first page and replaces prior rows rather than keeping stale contacts.

Categorical analytics: queue views, refresh, check-in, consultation start/complete, outcomes, duration and abandonment. Never transmit contacts, IDs, routes, counts, position, provider errors or medical information. Opt-out/DNT/GPC and pending-action privacy epochs remain enforced by shared analytics.

Local verification: full unit/integration suite, types, build, format and shared brand checks pass. Actual committed-source browser acceptance must cover390px English,320px enlarged Arabic/RTL and1440px desktop; public/own/staff privacy, confirmations, current-state outcomes, stale/retry/access clearance and telemetry. Reuse the career repo browser queue/template. Browser fixtures do not prove Firebase/provider acceptance or whole-product readiness.

Native queue controls and both emulator acceptance runs, final deployed all-platform analytics and full launch gates remain pending. This source feature does not activate production account writes.
