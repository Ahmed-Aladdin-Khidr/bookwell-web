import assert from "node:assert/strict";
export function validatePrivateAnalyticsPolicy(policy) {
  assert.deepEqual(Object.keys(policy).sort(), ["accountId", "exclusions", "rulesetId", "siteTag", "zoneId"]);
  assert.equal(policy.accountId, "0a5d47483e3cd5cbe0cd31f6b93fbd48");
  assert.equal(policy.zoneId, "fcf6e980e9f83cf8d3c6f468500e7054");
  assert.equal(policy.siteTag, "d4099345bffa4e048abeb4d4fe00ec51");
  assert.equal(policy.rulesetId, "8d8f0ae0-8eb7-4576-a094-36615c2cbfb3");
  const expected = new Map([
    ["app.bookwell.aladdinpop.com", ["*"]],
    ["app.booking.aladdinpop.com", ["*"]],
    ["api.bookwell.aladdinpop.com", ["*"]],
    ["api.booking.aladdinpop.com", ["*"]],
    ["booking.aladdinpop.com", ["/app", "/app/*", "/ar/app", "/ar/app/*"]],
  ]);
  assert.equal(policy.exclusions.length, expected.size);
  assert.equal(new Set(policy.exclusions.map(rule => rule.host)).size, expected.size);
  for (const rule of policy.exclusions) {
    assert.deepEqual(Object.keys(rule).sort(), ["host", "paths"]);
    assert.ok(expected.has(rule.host), "Only the exact private project destinations may be excluded");
    assert.deepEqual(rule.paths, expected.get(rule.host), "Public marketing paths must remain outside this change");
  }
  return policy;
}
