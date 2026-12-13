import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import { InstallGuide } from "./InstallGuide";
describe("installation guidance", () => {
  it("offers English/iPhone instructions without requesting notification permission or forcing installation", () => {
    render(<InstallGuide language="en" />);
    expect(screen.getByText("Install Bookwell")).toBeInTheDocument();
    expect(
      screen.getByText(/iPhone and iPad: open the Share menu/),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Install app" }),
    ).not.toBeInTheDocument();
  });
  it("prompts only after explicit action and remains usable after dismissal", async () => {
    render(<InstallGuide language="ar" />);
    const prompt = vi.fn(async () => {});
    const event = new Event("beforeinstallprompt", { cancelable: true });
    Object.assign(event, {
      prompt,
      userChoice: Promise.resolve({ outcome: "dismissed" }),
    });
    fireEvent(window, event);
    fireEvent.click(screen.getByText("إضافة Bookwell إلى جهازك"));
    expect(prompt).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "إضافة التطبيق" }));
    await waitFor(() => expect(prompt).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(
        screen.queryByRole("button", { name: "إضافة التطبيق" }),
      ).not.toBeInTheDocument(),
    );
    expect(screen.getByText(/iPhone وiPad:/)).toBeInTheDocument();
  });
  it("removes installation guidance after the browser reports successful installation", () => {
    render(<InstallGuide language="en" />);
    fireEvent(window, new Event("appinstalled"));
    expect(screen.queryByText("Install Bookwell")).not.toBeInTheDocument();
  });
});
