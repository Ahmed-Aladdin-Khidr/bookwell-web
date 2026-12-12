import { it, expect, vi } from "vitest";
import { consumeInvitation } from "./intent";
it("consumes a valid invitation once and clears its fragment before external sign-in", () => {
  const replaceState = vi.fn();
  const token = "a".repeat(43);
  expect(
    consumeInvitation(
      {
        hash: `#invite=${token}`,
        pathname: "/ar/app/",
        search: "?ap_notrack=1",
      },
      { replaceState },
    ),
  ).toEqual({ token });
  expect(replaceState).toHaveBeenCalledWith(null, "", "/ar/app/?ap_notrack=1");
});
it("clears malformed or duplicate invitation fragments and never treats them as tokens", () => {
  for (const hash of [
    "#invite=short",
    `#invite=${"a".repeat(43)}&invite=other`,
    "#invite=%3Cscript%3E",
  ]) {
    const replaceState = vi.fn();
    expect(
      consumeInvitation(
        { hash, pathname: "/app/", search: "" },
        { replaceState },
      ),
    ).toEqual({ invalid: true });
    expect(replaceState).toHaveBeenCalledOnce();
  }
});
it("leaves ordinary app anchors alone", () => {
  const replaceState = vi.fn();
  expect(
    consumeInvitation(
      { hash: "#main", pathname: "/app/", search: "" },
      { replaceState },
    ),
  ).toBeNull();
  expect(replaceState).not.toHaveBeenCalled();
});
