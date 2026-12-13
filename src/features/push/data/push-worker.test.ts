import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, it, expect, vi } from "vitest";
function fixture() {
  const handlers = new Map<string, (event: any) => void>(),
    showNotification = vi.fn(async () => {}),
    openWindow = vi.fn(async () => {}),
    skipWaiting = vi.fn(async () => {});
  runInNewContext(readFileSync("public/service-worker.js", "utf8"), {
    self: {
      location: { origin: "https://app.booking.aladdinpop.com" },
      registration: { showNotification },
      clients: { matchAll: async () => [], openWindow },
      skipWaiting,
      addEventListener: (type: string, handler: (event: any) => void) =>
        handlers.set(type, handler),
    },
    URL,
    Map,
    Response,
    Request,
    Error,
  });
  async function run(type: string, fields: object) {
    let pending: Promise<unknown> | undefined;
    handlers.get(type)!({
      ...fields,
      waitUntil: (value: Promise<unknown>) => {
        pending = value;
      },
    });
    await pending;
  }
  return { run, showNotification, openWindow, skipWaiting };
}
describe("private push worker", () => {
  it("ignores arbitrary titles, patient details, destinations and oversized payloads", async () => {
    const f = fixture();
    const payload = {
      title: "PRIVATE synthetic patient",
      body: "PRIVATE synthetic appointment",
      url: "https://attacker.invalid/",
    };
    await f.run("push", {
      data: { text: () => JSON.stringify(payload), json: () => payload },
    });
    expect(f.showNotification).toHaveBeenCalledWith(
      "Bookwell",
      expect.objectContaining({
        body: "You have an update in Bookwell. Open the app to view details.",
        data: { screen: "notifications" },
      }),
    );
    expect(JSON.stringify(f.showNotification.mock.calls)).not.toContain(
      "PRIVATE",
    );
    expect(JSON.stringify(f.showNotification.mock.calls)).not.toContain(
      "attacker",
    );
  });
  it("allows only the fixed Arabic generic message and always shows a notification for empty payloads", async () => {
    const f = fixture(),
      body = "لديك تحديث في Bookwell. افتح التطبيق للاطلاع على التفاصيل.";
    await f.run("push", {
      data: { text: () => JSON.stringify({ body }), json: () => ({ body }) },
    });
    expect(f.showNotification).toHaveBeenLastCalledWith(
      "Bookwell",
      expect.objectContaining({ body }),
    );
    await f.run("push", { data: null });
    expect(f.showNotification).toHaveBeenCalledTimes(2);
  });
  it("opens only the fixed authenticated inbox destination, ignoring notification URL data", async () => {
    const f = fixture(),
      close = vi.fn();
    await f.run("notificationclick", {
      notification: { close, data: { url: "https://attacker.invalid" } },
    });
    expect(close).toHaveBeenCalledOnce();
    expect(f.openWindow).toHaveBeenCalledWith(
      "https://app.booking.aladdinpop.com/app/#notifications",
    );
  });
  it("reports supported push capability and activates an update only after an explicit client request", async () => {
    const f = fixture(),
      postMessage = vi.fn();
    expect(f.skipWaiting).not.toHaveBeenCalled();
    await f.run("message", {
      origin: "https://app.booking.aladdinpop.com",
      data: { type: "bookwell-push-capability" },
      ports: [{ postMessage }],
    });
    expect(postMessage).toHaveBeenCalledWith({
      type: "bookwell-push-capability",
      version: 1,
    });
    expect(f.skipWaiting).not.toHaveBeenCalled();
    await f.run("message", {
      origin: "https://app.booking.aladdinpop.com",
      data: { type: "bookwell-activate-for-push" },
    });
    expect(f.skipWaiting).toHaveBeenCalledOnce();
  });
  it("rejects cross-origin, opaque and missing-origin worker messages", async () => {
    for (const origin of ["https://attacker.invalid", "null", "", undefined]) {
      const f = fixture(),
        postMessage = vi.fn();
      await f.run("message", {
        origin,
        data: { type: "bookwell-push-capability" },
        ports: [{ postMessage }],
      });
      await f.run("message", {
        origin,
        data: { type: "bookwell-activate-for-push" },
      });
      expect(postMessage).not.toHaveBeenCalled();
      expect(f.skipWaiting).not.toHaveBeenCalled();
    }
  });
});
