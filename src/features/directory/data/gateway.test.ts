import { it, expect, vi, afterEach } from "vitest";
import { publicDirectoryGateway } from "./gateway";
afterEach(() => vi.unstubAllGlobals());
it("makes anonymous fixed-origin public requests without credentials or redirects", async () => {
  const fetcher = vi.fn(async () =>
    Response.json({ clinics: [], nextAfter: null }),
  );
  vi.stubGlobal("fetch", fetcher);
  await publicDirectoryGateway().list(
    { specialty: "طب عام", location: "Synthetic city" },
    undefined,
    new AbortController().signal,
  );
  const [url, options] = fetcher.mock.calls[0] as unknown as [
    string,
    RequestInit,
  ];
  expect(new URL(url).origin).toBe("https://api.bookwell.aladdinpop.com");
  expect(new URL(url).pathname).toBe("/v1/directory");
  expect(new URL(url).searchParams.get("limit")).toBe("12");
  expect(new Headers(options.headers).has("authorization")).toBe(false);
  expect(options).toMatchObject({
    method: "GET",
    credentials: "omit",
    redirect: "error",
    cache: "no-store",
  });
});
