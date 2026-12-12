import { it, expect, vi } from "vitest";
import type { AuthGateway } from "../auth/gateway";
import { authWithUsage } from "./auth-gateway";
import { usage } from "./browser";
function gateway(): AuthGateway {
  return {
    subscribe: vi.fn(() => () => {}),
    google: vi.fn(async () => {}),
    signIn: vi.fn(async () => {}),
    signUp: vi.fn(async () => {}),
    recover: vi.fn(async () => {}),
    verify: vi.fn(async () => {}),
    refresh: vi.fn(async () => ({
      uid: "private-uid",
      email: "private@example.invalid",
      verified: false,
    })),
    accessToken: vi.fn(async () => "private-token"),
    signOut: vi.fn(async () => {}),
  };
}
it("preserves authentication behavior while excluding credentials and identity from telemetry", async () => {
  const original = gateway(),
    auth = authWithUsage(original)!;
  const track = vi.spyOn(usage, "track").mockImplementation(() => {});
  await auth.google();
  await auth.signIn("private@example.invalid", "private-password");
  await auth.signUp("private@example.invalid", "private-password");
  await auth.recover("private@example.invalid");
  await auth.verify();
  await auth.signOut();
  expect(original.signIn).toHaveBeenCalledWith(
    "private@example.invalid",
    "private-password",
  );
  expect(
    track.mock.calls
      .filter((call) => call[0] === "action_success")
      .map((call) => call[2]?.action),
  ).toEqual([
    "sign_in_google",
    "sign_in_email",
    "signup",
    "reset_password",
    "verify_email",
    "sign_out",
  ]);
  expect(JSON.stringify(track.mock.calls)).not.toContain("private");
  expect(auth.accessToken).toBe(original.accessToken);
  expect(auth.subscribe).toBe(original.subscribe);
  track.mockRestore();
});
it("verification checks distinguish completed verification from verification still required", async () => {
  const original = gateway(),
    auth = authWithUsage(original)!;
  const track = vi.spyOn(usage, "track").mockImplementation(() => {});
  const result = await auth.refresh();
  expect(result?.verified).toBe(false);
  expect(track.mock.calls.at(-1)?.[2]).toMatchObject({
    action: "check_verification",
    outcome: "verification_required",
  });
  vi.mocked(original.refresh).mockResolvedValueOnce({
    uid: "private-uid",
    email: "private@example.invalid",
    verified: true,
  });
  await auth.refresh();
  expect(track.mock.calls.at(-1)?.[2]).toMatchObject({ outcome: "success" });
  track.mockRestore();
});
it("preserves provider errors and reports only a safe cancellation category", async () => {
  const original = gateway(),
    error = {
      code: "auth/popup-closed-by-user",
      message: "private provider details",
    };
  vi.mocked(original.google).mockRejectedValueOnce(error);
  const track = vi.spyOn(usage, "track").mockImplementation(() => {});
  await expect(authWithUsage(original)!.google()).rejects.toBe(error);
  expect(track.mock.calls.at(-1)?.[2]).toMatchObject({ outcome: "cancelled" });
  expect(JSON.stringify(track.mock.calls)).not.toContain("private");
  track.mockRestore();
});
it("missing Firebase configuration stays unavailable instead of creating an identity", () => {
  expect(authWithUsage(null)).toBeNull();
});
