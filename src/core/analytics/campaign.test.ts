import type { UsageBatch } from "@aladdin/bookwell-contract/client";
import { describe, it, expect, vi } from "vitest";
import {
  CampaignAttribution,
  readCampaign,
  campaignStorageKey,
} from "./campaign";
import { UsageCollector } from "./usage";
const query = (name = "bookwell_mvp_launch") =>
  `?utm_source=linkedin&utm_medium=social&utm_campaign=${name}`;
function fixture() {
  const values = new Map<string, string>();
  return {
    getItem: vi.fn((key: string) => values.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => {
      values.set(key, value);
    }),
    removeItem: vi.fn((key: string) => {
      values.delete(key);
    }),
    values,
  };
}
describe("reviewed consent-aware campaigns", () => {
  it("maps only known LinkedIn social campaigns", () => {
    for (const [name, category] of Object.entries({
      bookwell_mvp_launch: "mvp_launch",
      bookwell_scheduled_video: "scheduled_video",
      bookwell_notifications: "notifications",
      bookwell_calendly: "calendly",
      bookwell_on_demand: "on_demand",
    }))
      expect(readCampaign(query(name))).toBe(category);
    for (const input of [
      query("person@example.invalid"),
      query("https://private.invalid"),
      query() + "&utm_campaign=bookwell_notifications",
      query().replace("linkedin", "unknown"),
      query().replace("social", "email"),
      "?utm_campaign=bookwell_mvp_launch",
      "?" + "x".repeat(4097),
    ])
      expect(readCampaign(input)).toBeUndefined();
  });
  it("does not read or write optional attribution before consent", () => {
    const store = fixture(),
      reader = new CampaignAttribution(() => store);
    expect(reader.current(false, query())).toBeUndefined();
    expect(store.getItem).not.toHaveBeenCalled();
    expect(store.setItem).not.toHaveBeenCalled();
  });
  it("stores a category and bounded expiry without raw URLs or extra query fields", () => {
    const store = fixture(),
      reader = new CampaignAttribution(
        () => store,
        () => 1000,
      );
    expect(
      reader.current(
        true,
        query() + "&email=private@example.invalid&invite=private-token",
      ),
    ).toBe("mvp_launch");
    expect(JSON.parse(store.values.get(campaignStorageKey)!)).toEqual({
      campaign: "mvp_launch",
      expiresAt: 1801000,
    });
    expect(JSON.stringify([...store.values])).not.toMatch(
      /private|utm_|linkedin|invite/,
    );
  });
  it("restores only a valid category and never extends its original lifetime", () => {
    const store = fixture(),
      first = new CampaignAttribution(
        () => store,
        () => 1000,
      );
    first.current(true, query());
    const next = new CampaignAttribution(
      () => store,
      () => 2000,
    );
    expect(next.current(true, "")).toBe("mvp_launch");
    expect(JSON.parse(store.values.get(campaignStorageKey)!).expiresAt).toBe(
      1801000,
    );
  });
  it("expires without repeatedly recapturing a stale URL", () => {
    let now = 1000;
    const store = fixture(),
      reader = new CampaignAttribution(
        () => store,
        () => now,
      );
    reader.current(true, query());
    now = 1801001;
    expect(reader.current(true, query())).toBeUndefined();
    expect(reader.current(true, query())).toBeUndefined();
    expect(store.values.size).toBe(0);
  });
  it("withdrawal clears persistent and memory attribution", () => {
    const store = fixture(),
      reader = new CampaignAttribution(() => store);
    reader.current(true, query());
    reader.current(false, query());
    expect(store.values.size).toBe(0);
    expect(reader.current(true, "")).toBeUndefined();
  });
  it("does not inherit an old campaign from a new invalid or encoded campaign input", () => {
    const store = fixture();
    new CampaignAttribution(() => store).current(true, query());
    expect(
      new CampaignAttribution(() => store).current(
        true,
        "?%75tm_campaign=private",
      ),
    ).toBeUndefined();
    expect(store.values.size).toBe(0);
    store.values.set(
      campaignStorageKey,
      JSON.stringify({
        campaign: "mvp_launch",
        expiresAt: Date.now() + 1000,
        email: "private",
      }),
    );
    expect(
      new CampaignAttribution(() => store).current(true, ""),
    ).toBeUndefined();
    expect(store.values.size).toBe(0);
  });
  it("keeps storage failure from blocking the app and revokes memory on withdrawal", () => {
    const reader = new CampaignAttribution(() => {
      throw Error("unavailable");
    });
    expect(reader.current(true, query())).toBe("mvp_launch");
    expect(reader.current(false, "")).toBeUndefined();
    expect(reader.current(true, "")).toBeUndefined();
  });
  it("emits attributed signup categories only after consent and clears on rejection", async () => {
    let allowed = false;
    const store = fixture(),
      reader = new CampaignAttribution(() => store),
      send = vi.fn(async (_batch: UsageBatch) => {});
    const usage = new UsageCollector(
      {
        allowed: () => allowed,
        language: () => "en",
        device: () => "mobile",
        mode: () => "browser",
        campaign: () => reader.current(allowed, query()),
        clearCampaign: () => reader.clear(),
      },
      send,
    );
    usage.track("action_success", "signup", {
      action: "signup",
      outcome: "success",
    });
    await usage.flush();
    expect(send).not.toHaveBeenCalled();
    allowed = true;
    usage.track("action_success", "signup", {
      action: "signup",
      outcome: "success",
    });
    await usage.flush();
    expect(send.mock.calls[0][0].events[0].campaign).toBe("mvp_launch");
    allowed = false;
    usage.track("screen_view", "signin");
    await usage.flush();
    expect(send).toHaveBeenCalledTimes(1);
    expect(store.values.size).toBe(0);
  });
});
