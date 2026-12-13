import { it, expect, vi, afterEach } from "vitest";
import { directoryOwnerGateway } from "./owner-gateway";
import type { AuthGateway } from "../../../core/auth/gateway";
afterEach(() => vi.unstubAllGlobals());
it("uses a fresh identity-bound bearer and fixed private transport for publication", async () => {
  const accessToken = vi.fn(async () => "synthetic");
  const fetcher = vi.fn(async () => Response.json({ published: false }));
  vi.stubGlobal("fetch", fetcher);
  const client = directoryOwnerGateway(
    { accessToken } as unknown as AuthGateway,
    "expected-uid",
  );
  await client.load(7, new AbortController().signal);
  await client.save(7, { published: false }, new AbortController().signal);
  expect(accessToken).toHaveBeenCalledTimes(2);
  expect(accessToken).toHaveBeenCalledWith("expected-uid");
  const [url, options] = fetcher.mock.calls[1] as unknown as [
    string,
    RequestInit,
  ];
  expect(url).toBe(
    "https://api.bookwell.aladdinpop.com/v1/clinics/7/directory",
  );
  expect(options).toMatchObject({
    method: "PATCH",
    credentials: "omit",
    redirect: "error",
    cache: "no-store",
  });
  expect(new Headers(options.headers).get("authorization")).toBe(
    "Bearer synthetic",
  );
  expect(JSON.parse(String(options.body))).toEqual({ published: false });
});
it("does not publish after the signed-in identity changes", async () => {
  const fetcher = vi.fn();
  vi.stubGlobal("fetch", fetcher);
  const client = directoryOwnerGateway(
    {
      accessToken: async () => {
        throw Error("identity_changed");
      },
    } as unknown as AuthGateway,
    "old-uid",
  );
  await expect(
    client.save(7, { published: false }, new AbortController().signal),
  ).rejects.toThrow("identity_changed");
  expect(fetcher).not.toHaveBeenCalled();
});
