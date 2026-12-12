import { it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AuthScreen } from "../../features/auth/AuthScreen";
import { DirectoryPage } from "../../features/directory/presentation/DirectoryPage";
import { usage } from "./browser";
afterEach(() => vi.restoreAllMocks());
it("switching auth language records only a fixed action and screen, preserving bilingual behavior", async () => {
  const track = vi.spyOn(usage, "track").mockImplementation(() => {});
  render(<AuthScreen gateway={null} />);
  await userEvent.click(screen.getByRole("button", { name: "العربية" }));
  expect(document.documentElement.dir).toBe("rtl");
  expect(
    track.mock.calls
      .filter((call) => call[2]?.action === "switch_language")
      .map((call) => [call[0], call[1], call[2]?.outcome]),
  ).toEqual([
    ["action_attempt", "signin", undefined],
    ["action_success", "signin", "success"],
  ]);
});
it("directory language navigation records categorical intent without its destination or filter values", async () => {
  const track = vi.spyOn(usage, "track").mockImplementation(() => {});
  render(
    <DirectoryPage
      language="en"
      client={{
        list: async () => ({ clinics: [], nextAfter: null }),
        profile: async () => {
          throw Error("unused");
        },
      }}
    />,
  );
  await screen.findByRole("heading", { name: "Find your clinic" });
  const link = screen.getByRole("link", { name: "العربية" });
  link.addEventListener("click", (event) => event.preventDefault());
  fireEvent.click(link);
  expect(link).toHaveAttribute("href", "/app/ar/clinics/");
  const calls = track.mock.calls.filter(
    (call) => call[2]?.action === "switch_language",
  );
  expect(calls.map((call) => [call[0], call[1], call[2]?.outcome])).toEqual([
    ["action_attempt", "clinic_directory", undefined],
    ["action_success", "clinic_directory", "success"],
  ]);
  expect(JSON.stringify(calls)).not.toContain("/app/");
});
