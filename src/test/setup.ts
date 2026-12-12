import { abandonUsageActions } from "../core/analytics/actions";
import "@testing-library/jest-dom/vitest";
import { beforeEach, afterEach } from "vitest";
import { cleanup } from "@testing-library/react";
afterEach(cleanup);

import { usage } from "../core/analytics/browser";
beforeEach(() => {
  Object.defineProperty(window, "doNotTrack", {
    configurable: true,
    value: "1",
  });
});
afterEach(() => {
  abandonUsageActions();
  usage.clear();
  Reflect.deleteProperty(window, "doNotTrack");
});
