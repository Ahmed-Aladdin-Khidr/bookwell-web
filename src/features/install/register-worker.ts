// Essential installation capability. No permissions prompt, telemetry or private caching.
export async function registerAppWorker(): Promise<ServiceWorkerRegistration | null> {
  if (
    !import.meta.env.PROD ||
    !window.isSecureContext ||
    !("serviceWorker" in navigator)
  )
    return null;
  try {
    return await navigator.serviceWorker.register("/service-worker.js", {
      scope: "/",
      updateViaCache: "none",
    });
  } catch {
    // Installation support must never prevent online clinic access.
    return null;
  }
}
