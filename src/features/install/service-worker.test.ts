import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, it, expect } from "vitest";
function worker({ redirected = false } = {}) {
  const listeners = new Map<string, (event: any) => void>(),
    stores = new Map<string, Map<string, Response>>();
  const bucket = (name: string) => {
    if (!stores.has(name)) stores.set(name, new Map());
    return stores.get(name)!;
  };
  let online = true;
  const cachedRedirectFlags: boolean[] = [];
  const caches = {
    open: async (name: string) => ({
      put: async (path: string, response: Response) => {
        cachedRedirectFlags.push(response.redirected);
        bucket(name).set(path, response.clone());
      },
    }),
    keys: async () => [...stores.keys()],
    delete: async (name: string) => stores.delete(name),
    match: async (path: string, options: { cacheName: string }) =>
      bucket(options.cacheName).get(path)?.clone(),
  };
  const origin = "https://app.booking.aladdinpop.com";
  const fetcher = async (request: Request) => {
    if (!online) throw Error("synthetic_offline");
    const path = new URL(request.url).pathname;
    if (path === "/offline.html") {
      const response = new Response(
        '<main data-bookwell-public-offline="1">Reconnect</main>',
        { headers: { "content-type": "text/html" } },
      );
      if (redirected)
        Object.defineProperty(response, "redirected", { value: true });
      return response;
    }
    if (path === "/app/brand/favicon.svg")
      return new Response("<svg/>", {
        headers: { "content-type": "image/svg+xml" },
      });
    return new Response("PRIVATE_SYNTHETIC_CLINIC_RESPONSE", {
      headers: { "content-type": "text/html" },
    });
  };
  class LocalRequest extends Request {
    constructor(input: string | URL, init?: RequestInit) {
      super(new URL(input, origin), init);
    }
  }
  runInNewContext(readFileSync("public/service-worker.js", "utf8"), {
    self: {
      location: { origin },
      clients: { claim: async () => {} },
      addEventListener: (name: string, fn: (event: any) => void) =>
        listeners.set(name, fn),
    },
    caches,
    fetch: fetcher,
    Request: LocalRequest,
    Response,
    URL,
    Map,
    Error,
  });
  async function lifecycle(name: string) {
    let pending: Promise<unknown> | undefined;
    listeners.get(name)!({
      waitUntil: (value: Promise<unknown>) => {
        pending = value;
      },
    });
    await pending;
  }
  async function fetchRequest(
    path: string,
    { method = "GET", mode = "navigate" } = {},
  ) {
    let response: Promise<Response> | undefined;
    listeners.get("fetch")!({
      request: { url: new URL(path, origin).href, method, mode },
      respondWith: (value: Promise<Response>) => {
        response = value;
      },
    });
    return response ? await response : null;
  }
  return {
    stores,
    cachedRedirectFlags,
    lifecycle,
    fetchRequest,
    setOffline: () => {
      online = false;
    },
  };
}
describe("private-safe operational service worker", () => {
  it("normalizes redirected public HTML before caching it for offline navigation", async () => {
    const w = worker({ redirected: true });
    await w.lifecycle("install");
    expect(w.cachedRedirectFlags).toEqual([false, false]);
    w.setOffline();
    expect(await (await w.fetchRequest("/ar/app/"))!.text()).toContain(
      "Reconnect",
    );
  });

  it("stores only reviewed public reconnect assets, never online navigations or API/POST responses", async () => {
    const w = worker();
    await w.lifecycle("install");
    const response = await w.fetchRequest("/app/?private=synthetic");
    expect(await response!.text()).toContain("PRIVATE_SYNTHETIC");
    expect(
      await w.fetchRequest("https://api.booking.aladdinpop.com/v1/me"),
    ).toBeNull();
    expect(await w.fetchRequest("/v1/me", { mode: "cors" })).toBeNull();
    expect(await w.fetchRequest("/app/", { method: "POST" })).toBeNull();
    expect(
      [...w.stores.values()].flatMap((store) => [...store.keys()]),
    ).toEqual(["/offline.html", "/app/brand/favicon.svg"]);
  });
  it("returns a generic offline screen without previously rendered clinical content", async () => {
    const w = worker();
    await w.lifecycle("install");
    await w.fetchRequest("/app/");
    w.setOffline();
    const offline = await w.fetchRequest("/ar/app/");
    const text = await offline!.text();
    expect(text).toContain("Reconnect");
    expect(text).not.toContain("PRIVATE_SYNTHETIC");
  });
  it("cleans only its versioned public cache and preserves unrelated browser storage", async () => {
    const w = worker();
    w.stores.set("bookwell-public-offline-old", new Map());
    w.stores.set("unrelated-storage", new Map());
    await w.lifecycle("install");
    await w.lifecycle("activate");
    expect(w.stores.has("bookwell-public-offline-old")).toBe(false);
    expect(w.stores.has("unrelated-storage")).toBe(true);
    expect(w.stores.has("bookwell-public-offline-v2")).toBe(true);
  });
});
