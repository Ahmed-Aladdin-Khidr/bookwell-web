# Private app analytics boundary

Actual deployed browser inspection found Cloudflare's automatically injected Web Analytics script on the private app before optional usage consent. The application collector's default-off setting cannot control provider-injected scripts.

`infrastructure/cloudflare/private-analytics.json` defines only exact private app/API host exclusions and the legacy private app paths. It does not disable the zone ruleset, change other sites, remove an existing rule or delete historical analytics. First-party app event collection remains subject to explicit consent, DNT and GPC.

The policy is validated by `tools/private-analytics-policy.mjs` and CI rejects marketing-wide, foreign, wildcard-host, incomplete or unrelated settings. Apply only through the existing personal-owner-verified operations adapter after inspecting/backing up the live rules and checking this exact reviewed policy. Preserve all existing rules and verify the added exclusions by read-back, then run the real deployed browser network check. Configuration read-back alone is not evidence that injection stopped.

Rollback removes only the newly created rule IDs from the private deployment receipt; do not delete a Web Analytics site or disable the zone. No provider token belongs in source, logs or receipts.

## Free-plan fallback

The zone RUM API rejected the first exclusion with HTTP409/maxRulesError; no additions were recorded. Do not upgrade or disable analytics for other sites. The private React origin sends `Cache-Control: no-store, no-transform` on every route, including the service worker. This retains private cache behavior and asks the proxy not to inject scripts. Cloudflare documents no-transform as preventing automatic beacon injection: https://developers.cloudflare.com/web-analytics/get-started/ . The API rules policy remains a reviewed plan, not an applied configuration. Actual deployed no-choice, DNT and GPC browser acceptance must pass before this fallback is considered effective.
