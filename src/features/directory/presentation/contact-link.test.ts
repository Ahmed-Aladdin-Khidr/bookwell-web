import { describe, it, expect } from "vitest";
import { publicEmailHref } from "./contact-link";
describe("public email URI construction", () => {
  it("preserves the address separator while encoding local-part punctuation", () => {
    expect(publicEmailHref("front+desk@example.com")).toBe(
      "mailto:front%2Bdesk@example.com",
    );
    expect(publicEmailHref("front?subject=example@example.com")).toBe(
      "mailto:front%3Fsubject%3Dexample@example.com",
    );
  });
  it("does not decode an earlier encoded separator or turn a local @ into the address separator", () => {
    expect(publicEmailHref("front%40desk@example.com")).toBe(
      "mailto:front%2540desk@example.com",
    );
    expect(publicEmailHref("front@desk@example.com")).toBe(
      "mailto:front%40desk@example.com",
    );
  });
  it("rejects header line breaks and malformed addresses without crashing rendering", () => {
    for (const value of [
      "missing",
      "@example.com",
      "front@",
      "front\r\nBcc:x@example.com",
      "\ud800@example.com",
    ])
      expect(publicEmailHref(value)).toBeUndefined();
  });
});
