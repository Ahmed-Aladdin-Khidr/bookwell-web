export type DeviceRecord = { actor: string; id: string; version: number };
const key = "bookwell.push.device.v1";
export async function actorKey(uid: string) {
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode("bookwell:push-device:" + uid),
  );
  return Array.from(new Uint8Array(bytes), (x) =>
    x.toString(16).padStart(2, "0"),
  ).join("");
}
export const deviceStore = {
  read(): DeviceRecord | null {
    try {
      const value = JSON.parse(localStorage.getItem(key) || "null");
      if (
        !value ||
        Object.keys(value).sort().join(",") !== "actor,id,version" ||
        !/^[a-f0-9]{64}$/.test(value.actor) ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(
          value.id,
        ) ||
        !Number.isSafeInteger(value.version) ||
        value.version < 0
      )
        return null;
      return value;
    } catch {
      return null;
    }
  },
  write(value: DeviceRecord) {
    localStorage.setItem(key, JSON.stringify(value));
  },
};
export type DeliverySubscription = {
  endpoint: string;
  p256dh: string;
  auth: string;
};
export interface BrowserPushDevice {
  supported(): boolean;
  permission(): NotificationPermission | "unsupported";
  requestPermission(): Promise<NotificationPermission>;
  subscribe(key: string): Promise<DeliverySubscription>;
  unsubscribe(): Promise<void>;
  lock<T>(signal: AbortSignal, task: () => Promise<T>): Promise<T>;
}
async function registration() {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      navigator.serviceWorker.ready,
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(Error("push_worker_unavailable")),
          10000,
        );
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}
async function workerForPush() {
  const worker = await registration();
  async function capability() {
    if (!worker.active) return false;
    return new Promise<boolean>((resolve) => {
      const channel = new MessageChannel();
      let done = false;
      const finish = (supported: boolean) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        channel.port1.close();
        channel.port2.close();
        resolve(supported);
      };
      const timer = setTimeout(() => finish(false), 600);
      channel.port1.onmessage = (event) =>
        finish(
          event.data?.type === "bookwell-push-capability" &&
            event.data.version === 1,
        );
      try {
        worker.active!.postMessage({ type: "bookwell-push-capability" }, [
          channel.port2,
        ]);
      } catch {
        finish(false);
      }
    });
  }
  if (await capability()) return worker;
  await worker.update();
  const deadline = Date.now() + 10000;
  while (Date.now() < deadline) {
    worker.waiting?.postMessage({ type: "bookwell-activate-for-push" });
    if (await capability()) return worker;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw Error("push_worker_unavailable");
}
export const browserPushDevice: BrowserPushDevice = {
  supported: () =>
    window.isSecureContext &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window &&
    "locks" in navigator,
  permission: () =>
    "Notification" in window ? Notification.permission : "unsupported",
  requestPermission: () => Notification.requestPermission(),
  async subscribe(key) {
    if (Notification.permission !== "granted")
      throw Error("push_permission_denied");
    if (!/^[A-Za-z0-9_-]{87}$/.test(key)) throw Error("push_not_configured");
    const publicKey = Uint8Array.from(
      atob(key.replaceAll("-", "+").replaceAll("_", "/") + "="),
      (x) => x.charCodeAt(0),
    );
    const worker = await workerForPush(),
      existing = await worker.pushManager.getSubscription();
    const oldKey = existing?.options.applicationServerKey;
    const sameKey =
      oldKey &&
      new Uint8Array(oldKey).length === publicKey.length &&
      new Uint8Array(oldKey).every(
        (value, index) => value === publicKey[index],
      );
    if (existing && !sameKey) await existing.unsubscribe();
    const subscription =
      (sameKey ? existing : null) ??
      (await worker.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: publicKey,
      }));
    const value = subscription.toJSON();
    if (!value.endpoint || !value.keys?.p256dh || !value.keys.auth)
      throw Error("push_subscription_invalid");
    return {
      endpoint: value.endpoint,
      p256dh: value.keys.p256dh,
      auth: value.keys.auth,
    };
  },
  async unsubscribe() {
    const worker = await navigator.serviceWorker.getRegistration("/");
    const subscription = await worker?.pushManager.getSubscription();
    if (subscription && !(await subscription.unsubscribe()))
      throw Error("push_unsubscribe_failed");
  },
  lock: async (signal, task) =>
    navigator.locks.request(
      "bookwell-push-device",
      { mode: "exclusive", signal },
      task,
    ),
};
