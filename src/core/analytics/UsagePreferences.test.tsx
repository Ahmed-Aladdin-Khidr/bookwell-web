import { beforeEach, afterEach, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { UsagePreferences } from "./UsagePreferences";
import {
  analyticsAllowed,
  analyticsOptOutKey,
  setAnalyticsPreference,
  usage,
} from "./browser";
beforeEach(() => {
  Reflect.deleteProperty(window, "doNotTrack");
  setAnalyticsPreference(true);
});
afterEach(() => {
  vi.restoreAllMocks();
  setAnalyticsPreference(true);
});
async function open() {
  render(<UsagePreferences language="en" />);
  const actor = userEvent.setup();
  await actor.click(screen.getByText("Usage privacy"));
  return actor;
}
it("lets people opt out without removing account or app state", async () => {
  const clear = vi.spyOn(usage, "clear"),
    actor = await open();
  await actor.click(
    screen.getByRole("checkbox", { name: "Share usage statistics" }),
  );
  expect(analyticsAllowed()).toBe(false);
  expect(localStorage.getItem(analyticsOptOutKey)).toBe("1");
  expect(clear).toHaveBeenCalled();
});
it("fails closed for the current page if preference storage stops working", async () => {
  const actor = await open();
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new Error("storage blocked");
  });
  await actor.click(screen.getByRole("checkbox"));
  expect(screen.getByRole("status")).toHaveTextContent("Tracking is off");
  expect(analyticsAllowed()).toBe(false);
});
it("browser privacy signals cannot be overridden by the app control", async () => {
  Object.defineProperty(window, "doNotTrack", {
    configurable: true,
    value: "1",
  });
  await open();
  expect(screen.getByRole("checkbox")).toBeDisabled();
  expect(screen.getByRole("checkbox")).not.toBeChecked();
  expect(analyticsAllowed()).toBe(false);
});
