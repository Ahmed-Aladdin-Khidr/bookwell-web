import { StrictMode } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WorkspaceGuide } from "./WorkspaceGuide";
const record = vi.hoisted(() => vi.fn());
vi.mock("../../core/analytics/actions", () => ({ recordUsage: record }));
function mount(language: "en" | "ar" = "en") {
  return render(
    <StrictMode>
      <nav>
        <a href="/clinics/" data-guide="clinics">
          Clinics
        </a>
        <button data-guide="appointments">Appointments</button>
        <button data-guide="notifications">Inbox</button>
        <button data-guide="account">Account</button>
        <WorkspaceGuide language={language} />
      </nav>
    </StrictMode>,
  );
}
beforeEach(() => {
  localStorage.clear();
  record.mockClear();
});
afterEach(cleanup);
describe("workspace guide", () => {
  it("highlights each destination without navigating and records fixed steps once", () => {
    mount();
    expect(
      screen.getByText("Clinics").classList.contains("guide-highlight"),
    ).toBe(true);
    expect(
      record.mock.calls.filter(([event]) => event === "tutorial_start"),
    ).toHaveLength(1);
    for (const target of ["Appointments", "Inbox", "Account"]) {
      fireEvent.click(screen.getByRole("button", { name: "Next" }));
      expect(
        screen.getByText(target).classList.contains("guide-highlight"),
      ).toBe(true);
    }
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(screen.queryByRole("complementary")).toBeNull();
    expect(document.querySelector(".guide-highlight")).toBeNull();
    expect(localStorage.getItem("bookwell.workspaceGuide.v1")).toBe("seen");
    expect(record).toHaveBeenCalledWith("tutorial_complete", "profile", {
      action: "tutorial",
      step: 4,
    });
    expect(
      record.mock.calls.filter(([event]) => event === "tutorial_step"),
    ).toHaveLength(4);
    expect(document.activeElement).toBe(
      screen.getByRole("button", { name: "Show me around" }),
    );
  });
  it("Escape skips, restores focus, remembers dismissal and permits replay", () => {
    const view = mount();
    fireEvent.keyDown(screen.getByRole("complementary"), { key: "Escape" });
    expect(record).toHaveBeenCalledWith("tutorial_skip", "profile", {
      action: "tutorial",
      step: 1,
    });
    view.unmount();
    mount();
    expect(screen.queryByRole("complementary")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Show me around" }));
    expect(
      screen.getByRole("heading", { name: "Find your clinic" }),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Skip guide" }));
    expect(document.querySelector(".guide-highlight")).toBeNull();
  });
  it("supports Arabic and Back without changing any product data", () => {
    mount("ar");
    fireEvent.click(screen.getByRole("button", { name: "التالي" }));
    expect(screen.getByRole("heading", { name: "تابع مواعيدك" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "السابق" }));
    expect(
      screen.getByRole("heading", { name: "ابحث عن عيادتك" }),
    ).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "السابق" }).hasAttribute("disabled"),
    ).toBe(true);
  });
  it("removes highlight when the authenticated workspace unmounts", () => {
    const view = mount();
    view.unmount();
    expect(document.querySelector(".guide-highlight")).toBeNull();
  });
});
