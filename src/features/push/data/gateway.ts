import {
  PushApi,
  type PushConfiguration,
  type PushInstallation,
  type WebPushRegistration,
} from "@aladdin/bookwell-contract/client";
import validateConfiguration from "@aladdin/bookwell-contract/validators/push-configuration";
import validateInstallation from "@aladdin/bookwell-contract/validators/push-installation";
import validateReceipt from "@aladdin/bookwell-contract/validators/push-test-receipt";
import { privateConfiguration } from "../../../core/api/configuration";
import type { AuthGateway } from "../../../core/auth/gateway";
export interface PushGateway {
  configuration(signal: AbortSignal): Promise<PushConfiguration>;
  load(id: string, signal: AbortSignal): Promise<PushInstallation>;
  register(
    input: WebPushRegistration,
    signal: AbortSignal,
  ): Promise<PushInstallation>;
  disable(
    id: string,
    version: number,
    signal: AbortSignal,
  ): Promise<PushInstallation>;
  test(id: string, signal: AbortSignal): Promise<void>;
}
export function pushGateway(auth: AuthGateway, uid: string): PushGateway {
  const api = new PushApi(privateConfiguration(auth, uid));
  const checked = (id: string, value: PushInstallation) => {
    if (!validateInstallation(value) || value.installationId !== id)
      throw Error("invalid_push_response");
    return value;
  };
  return {
    async configuration(signal) {
      const value = await api.getPushConfiguration({ signal });
      if (
        !validateConfiguration(value) ||
        (value.webAvailable && !value.vapidPublicKey)
      )
        throw Error("invalid_push_response");
      return value;
    },
    async load(installationId, signal) {
      return checked(
        installationId,
        await api.getMyPushInstallation({ installationId }, { signal }),
      );
    },
    async register(webPushRegistration, signal) {
      return checked(
        webPushRegistration.installationId,
        await api.registerWebPush({ webPushRegistration }, { signal }),
      );
    },
    async disable(installationId, expectedVersion, signal) {
      return checked(
        installationId,
        await api.disableMyPushInstallation(
          {
            installationId,
            pushDisable: {
              expectedVersion,
              confirmDisable: true,
              requestId: crypto.randomUUID(),
            },
          },
          { signal },
        ),
      );
    },
    async test(installationId, signal) {
      const value = await api.testMyPushInstallation(
        {
          installationId,
          pushTest: { confirmTest: true, requestId: crypto.randomUUID() },
        },
        { signal },
      );
      if (!validateReceipt(value)) throw Error("invalid_push_response");
    },
  };
}
