import { it, expect } from "vitest";
import { preferredLanguage, defaultAppLanguage } from "./default-language";
it("uses the first supported browser language including regional Arabic", () => {
  expect(preferredLanguage(["ar-EG", "en-US"])).toBe("ar");
  expect(preferredLanguage(["en-GB", "ar"])).toBe("en");
  expect(preferredLanguage(["fr-FR", "AR_sa"])).toBe("ar");
});
it("falls back to English when no supported locale exists", () => {
  expect(preferredLanguage(["fr-FR"])).toBe("en");
  expect(preferredLanguage([])).toBe("en");
});
it("honors explicit Arabic app links while default routes use browser preferences", () => {
  expect(defaultAppLanguage("/app/ar/", ["en-US"])).toBe("ar");
  expect(defaultAppLanguage("/app/", ["ar-SA"])).toBe("ar");
  expect(defaultAppLanguage("/app/manage/", ["en-US"])).toBe("en");
});
