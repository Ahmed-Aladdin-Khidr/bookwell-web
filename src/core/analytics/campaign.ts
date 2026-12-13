import type { UsageEvent } from "@aladdin/bookwell-contract/client";
export type Campaign = NonNullable<UsageEvent["campaign"]>;
const registry = {
  bookwell_mvp_launch: "mvp_launch",
  bookwell_scheduled_video: "scheduled_video",
  bookwell_notifications: "notifications",
  bookwell_calendly: "calendly",
  bookwell_on_demand: "on_demand",
} as const satisfies Record<string, Campaign>;
const categories = new Set<string>(Object.values(registry));
export const campaignStorageKey = "bookwell.analytics.campaign.v1";
const lifetime = 30 * 60 * 1000;
type RecordValue = { campaign: Campaign; expiresAt: number };
type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;
export function readCampaign(search: string): Campaign | undefined {
  if (search.length > 4096) return;
  const query = new URLSearchParams(search);
  if (
    ["utm_source", "utm_medium", "utm_campaign"].some(
      (key) => query.getAll(key).length !== 1,
    )
  )
    return;
  if (
    query.get("utm_source") !== "linkedin" ||
    query.get("utm_medium") !== "social"
  )
    return;
  const name = query.get("utm_campaign")!;
  return Object.hasOwn(registry, name)
    ? registry[name as keyof typeof registry]
    : undefined;
}
/** Consent-gated category only. Never persists the incoming URL, raw UTM or identity. */
export class CampaignAttribution {
  private captured = false;
  private value: RecordValue | undefined;
  constructor(
    private storage: () => Store,
    private now: () => number = Date.now,
  ) {}
  clear() {
    this.captured = false;
    this.value = undefined;
    try {
      this.storage().removeItem(campaignStorageKey);
    } catch {
      /* memory already cleared */
    }
  }
  current(allowed: boolean, search: string): Campaign | undefined {
    if (!allowed) {
      this.clear();
      return;
    }
    const now = this.now();
    if (!this.captured) {
      this.captured = true;
      const campaign = readCampaign(search);
      if (campaign) {
        this.value = { campaign, expiresAt: now + lifetime };
        try {
          this.storage().setItem(
            campaignStorageKey,
            JSON.stringify(this.value),
          );
        } catch {
          /* bounded memory only */
        }
      } else if (
        search.length > 4096 ||
        ["utm_source", "utm_medium", "utm_campaign"].some((key) =>
          new URLSearchParams(search).has(key),
        )
      ) {
        this.value = undefined;
        try {
          this.storage().removeItem(campaignStorageKey);
        } catch {
          /* no persistence required */
        }
      } else {
        try {
          const stored = JSON.parse(
            this.storage().getItem(campaignStorageKey) || "null",
          );
          if (
            stored &&
            Object.keys(stored).sort().join(",") === "campaign,expiresAt" &&
            categories.has(stored.campaign) &&
            Number.isSafeInteger(stored.expiresAt) &&
            stored.expiresAt > now &&
            stored.expiresAt <= now + lifetime
          )
            this.value = stored;
          else this.storage().removeItem(campaignStorageKey);
        } catch {
          /* unknown attribution remains absent */
        }
      }
    }
    if (
      this.value &&
      (this.value.expiresAt <= now || this.value.expiresAt > now + lifetime)
    ) {
      this.value = undefined;
      try {
        this.storage().removeItem(campaignStorageKey);
      } catch {
        /* no stale attribution */
      }
    }
    return this.value?.campaign;
  }
}
