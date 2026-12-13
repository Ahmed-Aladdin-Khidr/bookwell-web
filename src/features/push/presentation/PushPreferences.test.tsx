import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, it, expect, vi } from "vitest";
import type { DeviceRecord } from "../data/device";
import type { AuthGateway } from "../../../core/auth/gateway";
const mocks = vi.hoisted(() => {
  let record: DeviceRecord | null = null,
    permission: NotificationPermission = "default";
  const installation = (id: string, version = 0, enabled = false) => ({
    installationId: id,
    version,
    enabled,
    transport: enabled ? "webpush" : null,
    language: "en",
    updatedAt: 1800000000000,
  });
  const api = {
    configuration: vi.fn(async () => ({
      webAvailable: true,
      androidAvailable: false,
      vapidPublicKey: "x".repeat(87),
    })),
    load: vi.fn(async (id: string) =>
      installation(id, record?.version ?? 0, (record?.version ?? 0) > 0),
    ),
    register: vi.fn(async (input: any) =>
      installation(input.installationId, input.expectedVersion + 1, true),
    ),
    disable: vi.fn(async (id: string, version: number) =>
      installation(id, version + 1, false),
    ),
    test: vi.fn(async () => {}),
  };
  const device = {
    supported: () => true,
    permission: () => permission,
    requestPermission: vi.fn(async (): Promise<NotificationPermission> => {
      permission = "granted";
      return permission;
    }),
    subscribe: vi.fn(async () => ({
      endpoint: "https://fcm.googleapis.com/fcm/send/synthetic",
      p256dh: "x".repeat(87),
      auth: "a".repeat(22),
    })),
    unsubscribe: vi.fn(async () => {}),
    lock: async (_signal: AbortSignal, task: () => Promise<unknown>) => task(),
  };
  const store = {
    read: () => record,
    write: (value: DeviceRecord) => {
      record = value;
    },
  };
  return {
    api,
    device,
    store,
    reset: () => {
      record = null;
      permission = "default";
    },
  };
});
vi.mock("../data/device", () => ({
  actorKey: async () => "a".repeat(64),
  browserPushDevice: mocks.device,
  deviceStore: mocks.store,
}));
vi.mock("../data/gateway", () => ({ pushGateway: () => mocks.api }));
import { PushPreferences } from "./PushPreferences";
const auth = {} as AuthGateway;
beforeEach(() => {
  vi.clearAllMocks();
  mocks.reset();
});
describe("notification preferences UI", () => {
  it("keeps preferences collapsed and does not request permission on opening", async () => {
    const user = userEvent.setup();
    render(<PushPreferences auth={auth} uid="synthetic" language="en" />);
    expect(mocks.api.configuration).not.toHaveBeenCalled();
    await user.click(screen.getByText("Push notifications"));
    await screen.findByRole("button", { name: "Enable on this device" });
    expect(mocks.device.requestPermission).not.toHaveBeenCalled();
    expect(mocks.device.subscribe).not.toHaveBeenCalled();
  });
  it("requests permission only after explicit enable and reports a queued test without claiming delivery", async () => {
    const user = userEvent.setup();
    render(<PushPreferences auth={auth} uid="synthetic" language="en" />);
    await user.click(screen.getByText("Push notifications"));
    await user.click(
      await screen.findByRole("button", { name: "Enable on this device" }),
    );
    await screen.findByText("Enabled on this device.");
    expect(mocks.device.requestPermission).toHaveBeenCalledOnce();
    expect(
      screen.queryByRole("button", { name: "Enable on this device" }),
    ).not.toBeInTheDocument();
    await user.click(
      screen.getByRole("button", { name: "Send a test notification" }),
    );
    await screen.findByText(
      "Test requested. Delivery depends on your browser and connection.",
    );
    expect(mocks.api.test).toHaveBeenCalledOnce();
  });
  it("shows Arabic denial feedback without registering a private subscription", async () => {
    vi.mocked(mocks.device.requestPermission).mockResolvedValueOnce("denied");
    const user = userEvent.setup();
    render(<PushPreferences auth={auth} uid="synthetic" language="ar" />);
    await user.click(screen.getByText("الإشعارات الفورية"));
    await user.click(
      await screen.findByRole("button", { name: "تفعيلها على هذا الجهاز" }),
    );
    await waitFor(() =>
      expect(
        screen.getByText(
          "لم يُمنح إذن الإشعارات. يمكنك متابعة استخدام التطبيق دون إشعارات فورية.",
        ),
      ).toBeInTheDocument(),
    );
    expect(mocks.api.register).not.toHaveBeenCalled();
  });
});
