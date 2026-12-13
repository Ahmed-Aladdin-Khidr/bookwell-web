import { describe, it, expect, vi } from "vitest";
import type { PushInstallation } from "@aladdin/bookwell-contract/client";
import { PushCoordinator, type PushDeviceStore } from "./coordinator";
import type { DeviceRecord, BrowserPushDevice } from "../data/device";
import type { PushGateway } from "../data/gateway";
const actor = "a".repeat(64),
  id = "12345678-1234-4234-8234-123456789abc";
function fixture(initial: DeviceRecord | null = null) {
  let record = initial;
  const store: PushDeviceStore = {
    read: () => record,
    write: (value) => {
      record = value;
    },
  };
  const installation = (
    key = id,
    version = 3,
    enabled = true,
  ): PushInstallation => ({
    installationId: key,
    version,
    enabled,
    transport: enabled ? "webpush" : null,
    language: "en",
    updatedAt: 1800000000000,
  });
  const api: PushGateway = {
    configuration: vi.fn(async () => ({
      webAvailable: true,
      androidAvailable: false,
      vapidPublicKey: "x".repeat(87),
    })),
    load: vi.fn(async (key) => installation(key)),
    register: vi.fn(async (input) =>
      installation(input.installationId, input.expectedVersion + 1),
    ),
    disable: vi.fn(async (key, version) =>
      installation(key, version + 1, false),
    ),
    test: vi.fn(async () => {}),
  };
  const device: BrowserPushDevice = {
    supported: () => true,
    permission: () => "default",
    requestPermission: vi.fn(async () => "granted" as const),
    subscribe: vi.fn(async () => ({
      endpoint: "https://fcm.googleapis.com/fcm/send/synthetic",
      p256dh: "x".repeat(87),
      auth: "a".repeat(22),
    })),
    unsubscribe: vi.fn(async () => {}),
    lock: async (_signal, task) => task(),
  };
  const coordinator = new PushCoordinator(actor, api, device, store),
    signal = new AbortController().signal;
  return {
    coordinator,
    api,
    device,
    store,
    signal,
    get record() {
      return record;
    },
  };
}
describe("push permission and identity lifecycle", () => {
  it("still disables server delivery when browser unsubscribe fails", async () => {
    const f = fixture({ actor, id, version: 2 });
    vi.mocked(f.device.unsubscribe).mockRejectedValue(
      Error("provider unavailable"),
    );
    await f.coordinator.disable(f.signal);
    expect(f.api.disable).toHaveBeenCalledWith(id, 3, f.signal);
    expect(f.record?.version).toBe(4);
  });

  it("status never requests permission, subscribes, or invents a persistent device identifier", async () => {
    const f = fixture();
    expect((await f.coordinator.status(f.signal)).available).toBe(true);
    expect(f.device.requestPermission).not.toHaveBeenCalled();
    expect(f.device.subscribe).not.toHaveBeenCalled();
    expect(f.record).toBeNull();
  });
  it("requires confirmed availability and an explicit permission grant before registering private delivery data", async () => {
    const f = fixture();
    await expect(f.coordinator.enable("en", f.signal)).rejects.toThrow(
      "push_not_configured",
    );
    expect(f.device.requestPermission).not.toHaveBeenCalled();
    await f.coordinator.status(f.signal);
    vi.mocked(f.device.requestPermission).mockResolvedValue("denied");
    await expect(f.coordinator.enable("en", f.signal)).rejects.toThrow(
      "push_permission_denied",
    );
    expect(f.device.subscribe).not.toHaveBeenCalled();
    expect(f.api.register).not.toHaveBeenCalled();
  });
  it("uses current server version and stores only a pseudonymous actor/device/version record", async () => {
    const f = fixture({ actor, id, version: 1 });
    await f.coordinator.status(f.signal);
    await f.coordinator.enable("ar", f.signal);
    expect(f.api.register).toHaveBeenCalledWith(
      expect.objectContaining({
        installationId: id,
        expectedVersion: 3,
        language: "ar",
        confirmPermission: true,
      }),
      f.signal,
    );
    expect(f.record).toEqual({ actor, id, version: 4 });
    expect(JSON.stringify(f.record)).not.toContain("fcm.googleapis.com");
  });
  it("old-account logout cannot unsubscribe or disable a device now owned by another identity", async () => {
    const f = fixture({ actor: "b".repeat(64), id, version: 2 });
    await f.coordinator.disable(f.signal);
    expect(f.device.unsubscribe).not.toHaveBeenCalled();
    expect(f.api.disable).not.toHaveBeenCalled();
  });
  it("opt-out stops the provider subscription even when the backend is offline", async () => {
    const f = fixture({ actor, id, version: 2 });
    vi.mocked(f.api.load).mockRejectedValue(Error("offline"));
    await expect(f.coordinator.disable(f.signal)).rejects.toThrow("offline");
    expect(f.device.unsubscribe).toHaveBeenCalledOnce();
    expect(f.api.disable).not.toHaveBeenCalled();
  });
  it("switching accounts replaces the old provider capability and uses a fresh installation ID", async () => {
    const f = fixture({ actor: "b".repeat(64), id, version: 2 });
    await f.coordinator.status(f.signal);
    await f.coordinator.enable("en", f.signal);
    expect(f.device.unsubscribe).toHaveBeenCalledOnce();
    expect(f.record?.actor).toBe(actor);
    expect(f.record?.id).not.toBe(id);
  });
  it("self-test requires an enabled installation belonging to the current identity", async () => {
    const f = fixture();
    await expect(f.coordinator.test(f.signal)).rejects.toThrow(
      "push_not_enabled",
    );
    expect(f.api.test).not.toHaveBeenCalled();
  });
});
