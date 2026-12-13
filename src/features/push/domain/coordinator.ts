import type { PushInstallation } from "@aladdin/bookwell-contract/client";
import type { Language } from "../../../core/i18n/messages";
import type { PushGateway } from "../data/gateway";
import type { DeviceRecord, BrowserPushDevice } from "../data/device";
export type PushDeviceStore = {
  read(): DeviceRecord | null;
  write(value: DeviceRecord): void;
};
export class PushCoordinator {
  private prepared = false;
  constructor(
    private actor: string,
    private api: PushGateway,
    private device: BrowserPushDevice,
    private store: PushDeviceStore,
  ) {}
  async status(signal: AbortSignal) {
    const configuration = await this.api.configuration(signal),
      record = this.store.read();
    const installation =
      record?.actor === this.actor
        ? await this.api.load(record.id, signal)
        : null;
    this.prepared =
      this.device.supported() &&
      configuration.webAvailable &&
      configuration.vapidPublicKey !== null;
    return {
      available:
        this.device.supported() &&
        configuration.webAvailable &&
        configuration.vapidPublicKey !== null,
      permission: this.device.permission(),
      installation,
    };
  }
  async enable(
    language: Language,
    signal: AbortSignal,
  ): Promise<PushInstallation> {
    if (!this.prepared || !this.device.supported())
      throw Error("push_not_configured");
    // This call runs directly from the user's click, before any network/lock await.
    if ((await this.device.requestPermission()) !== "granted")
      throw Error("push_permission_denied");
    return this.device.lock(signal, async () => {
      const configuration = await this.api.configuration(signal);
      if (
        !this.device.supported() ||
        !configuration.webAvailable ||
        !configuration.vapidPublicKey
      )
        throw Error("push_not_configured");
      const previous = this.store.read();
      let record = previous;
      if (record?.actor !== this.actor) {
        await this.device.unsubscribe();
        record = { actor: this.actor, id: crypto.randomUUID(), version: 0 };
        this.store.write(record);
      }
      const current = await this.api.load(record.id, signal);
      const subscription = await this.device.subscribe(
        configuration.vapidPublicKey,
      );
      if (signal.aborted) throw new DOMException("Aborted", "AbortError");
      const result = await this.api.register(
        {
          ...subscription,
          installationId: record.id,
          requestId: crypto.randomUUID(),
          expectedVersion: current.version,
          confirmPermission: true,
          language,
        },
        signal,
      );
      this.store.write({ ...record, version: result.version });
      return result;
    });
  }
  async disable(signal: AbortSignal) {
    return this.device.lock(signal, async () => {
      const record = this.store.read();
      if (!record || record.actor !== this.actor) return;
      // Stop this browser's provider capability first, even when the API is offline.
      try {
        await this.device.unsubscribe();
      } catch {
        /* Still attempt server opt-out if the provider is unavailable. */
      }
      const current = await this.api.load(record.id, signal),
        result = await this.api.disable(record.id, current.version, signal);
      this.store.write({ ...record, version: result.version });
    });
  }
  async test(signal: AbortSignal) {
    return this.device.lock(signal, async () => {
      const record = this.store.read();
      if (!record || record.actor !== this.actor)
        throw Error("push_not_enabled");
      const current = await this.api.load(record.id, signal);
      if (!current.enabled) throw Error("push_not_enabled");
      await this.api.test(record.id, signal);
    });
  }
}
