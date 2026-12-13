# Browser push client

Depends on immutable SDK0.15 (`0d8d88accfbd6f6b9e6d75f2c7a16a3845fffb98`), the merged API push feature and the standalone PWA worker. Production push remains gated off until provider and delivery acceptance.

Collapsed EN/AR inbox preferences check capability only after opening; they never request permission automatically. Enable invokes the native browser permission request directly from the user click before network/lock awaits. Only a granted choice proceeds to subscription and a bearer-authenticated body registration. Existing browser subscriptions are replaced on account switches or VAPID-key changes. The worker capability handshake can activate a compatible update after explicit opt-in without reloading forms.

A browser-wide Web Lock serializes changes and logout cleanup. Local storage holds only a hashed actor, random installation ID and version, never endpoint/token/keys. Account identity comes from the existing guarded Firebase gateway. Opt-out attempts browser unsubscribe before server cleanup; a provider unsubscribe failure still attempts server opt-out. A stale account's logout does not touch a newer account's installation. If both provider and server cleanup fail offline, sign-out still removes private access; generic notifications contain no clinical information. Real lifecycle acceptance must exercise this boundary.

Web Push payloads display fixed generic EN/AR text only. Arbitrary titles, clinical content and supplied destinations are ignored. Clicking opens the fixed authenticated inbox intent; the fragment is consumed before React/Firebase. No private content/API responses are cached. Self-test says requested/queued, never delivered. Only bounded categorical push actions enter existing privacy-aware telemetry.

Required before enabling: real encrypted provider configuration, installed-browser/iPhone support checks, actual push receipt, denial/revocation, update, account switch and logout acceptance; final mobile/desktop accessibility/performance. Tests and local hosting checks do not establish live delivery.
