import type { AuthGateway } from "../../../core/auth/gateway";
import { PushCoordinator } from "../domain/coordinator";
import { actorKey, browserPushDevice, deviceStore } from "./device";
import { pushGateway } from "./gateway";
export async function stopPushBeforeLogout(auth: AuthGateway, uid: string) {
  if (!browserPushDevice.supported() || !deviceStore.read()) return;
  const controller = new AbortController(),
    timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const actor = await actorKey(uid);
    await new PushCoordinator(
      actor,
      pushGateway(auth, uid),
      browserPushDevice,
      deviceStore,
    ).disable(controller.signal);
  } catch {
    /* Provider unsubscribe runs before API cleanup. Logout still completes offline. */
  } finally {
    clearTimeout(timeout);
  }
}
