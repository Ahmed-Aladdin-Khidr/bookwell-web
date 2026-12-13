import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { validatePrivateAnalyticsPolicy } from "./private-analytics-policy.mjs";
const policy = JSON.parse(fs.readFileSync(new URL("../infrastructure/cloudflare/private-analytics.json", import.meta.url), "utf8"));
test("the private-only policy preserves exact project and destination boundaries", () => {
  assert.equal(validatePrivateAnalyticsPolicy(policy), policy);
});
test("marketing-wide, foreign and wildcard-host exclusions are rejected", () => {
  for (const host of ["bookwell.aladdinpop.com", "aladdinpop.com", "*.aladdinpop.com", "app.bookwell.aladdinpop.com.evil.invalid"]) {
    const changed = structuredClone(policy); changed.exclusions[0].host = host;
    assert.throws(() => validatePrivateAnalyticsPolicy(changed));
  }
  const changed = structuredClone(policy); changed.exclusions[4].paths = ["*"];
  assert.throws(() => validatePrivateAnalyticsPolicy(changed));
});
test("missing private hosts and unrelated settings cannot pass policy validation", () => {
  const missing = structuredClone(policy); missing.exclusions.pop();
  assert.throws(() => validatePrivateAnalyticsPolicy(missing));
  const changed = structuredClone(policy); changed.enabled = false;
  assert.throws(() => validatePrivateAnalyticsPolicy(changed));
});
