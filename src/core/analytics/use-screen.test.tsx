import { StrictMode } from "react";
import { it, expect, vi } from "vitest";
import { render } from "@testing-library/react";
import { useUsageScreen } from "./use-screen";
import { usage } from "./browser";
function Screen({ screen }: { screen: "signin" | "profile" }) {
  useUsageScreen(screen);
  return <p>Screen</p>;
}
it("counts a visible screen once through StrictMode effect replay and records actual screen changes", () => {
  const track = vi.spyOn(usage, "track").mockImplementation(() => {});
  const view = render(
    <StrictMode>
      <Screen screen="signin" />
    </StrictMode>,
  );
  expect(track).toHaveBeenCalledTimes(1);
  view.rerender(
    <StrictMode>
      <Screen screen="profile" />
    </StrictMode>,
  );
  expect(track.mock.calls.map((call) => call.slice(0, 2))).toEqual([
    ["screen_view", "signin"],
    ["screen_view", "profile"],
  ]);
  track.mockRestore();
});
