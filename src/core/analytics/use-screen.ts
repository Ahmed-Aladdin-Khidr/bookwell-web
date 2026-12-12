import { useEffect, useRef } from "react";
import type { UsageEvent } from "@aladdin/bookwell-contract/client";
import { recordUsage } from "./actions";
/** StrictMode remount effects do not duplicate a screen view. No route is collected. */
export function useUsageScreen(screen: UsageEvent["screen"], enabled = true) {
  const previous = useRef<UsageEvent["screen"] | null>(null);
  useEffect(() => {
    if (!enabled) {
      previous.current = null;
      return;
    }
    if (enabled && previous.current !== screen) {
      previous.current = screen;
      recordUsage("screen_view", screen);
    }
  }, [screen, enabled]);
}
