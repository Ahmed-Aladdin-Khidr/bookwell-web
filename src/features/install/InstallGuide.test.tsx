import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import { InstallGuide } from "./InstallGuide";
describe("installation guidance", () => {
  for (const language of ["en", "ar"] as const) {
    it(`opens the screenshot guide from the visible ${language} iPhone shortcut without prompting install`, () => {
      render(<InstallGuide language={language} />);
      const ar = language === "ar";
      expect(
        screen.getByRole("link", {
          name: ar ? "تنزيل Android" : "Android download",
        }),
      ).toHaveAttribute(
        "href",
        `https://bookwell.aladdinpop.com${ar ? "/ar" : ""}/downloads/#android`,
      );
      fireEvent.click(
        screen.getByRole("button", {
          name: ar
            ? "تثبيت على آيفون — بالصور"
            : "Install on iPhone — pictures",
        }),
      );
      expect(document.getElementById("iphone-install-guide")).toHaveAttribute(
        "open",
      );
      expect(screen.getAllByRole("img")).toHaveLength(6);
      expect(
        screen.getByRole("link", {
          name: ar ? "افتح Bookwell" : "Open Bookwell",
        }),
      ).toHaveAttribute("href", ar ? "/ar/app/" : "/app/");
    });
  }

  it("offers English/iPhone instructions without requesting notification permission or forcing installation", () => {
    render(<InstallGuide language="en" />);
    expect(screen.getByText("Install Bookwell")).toBeInTheDocument();
    expect(
      screen.getByText("Bookwell on iPhone, in pictures"),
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
    expect(screen.getByText("Bookwell على آيفون، بالصور")).toBeInTheDocument();
  });
  it("removes installation guidance after the browser reports successful installation", () => {
    render(<InstallGuide language="en" />);
    fireEvent(window, new Event("appinstalled"));
    expect(screen.queryByText("Install Bookwell")).not.toBeInTheDocument();
  });
});
