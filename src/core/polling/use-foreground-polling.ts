import { useCallback, useEffect, useRef, useState } from "react";
import {
  ForegroundPoller,
  type PollingSnapshot,
  type PollingPolicy,
} from "./foreground-poller";
const neverTerminal = () => false;
export function useForegroundPolling<T>(
  policy: PollingPolicy,
  scope: string,
  load: (signal: AbortSignal) => Promise<T>,
  terminal: (data: T) => boolean = neverTerminal,
) {
  const [state, setState] = useState<{
      scope: string;
      value: PollingSnapshot<T>;
    } | null>(null),
    poller = useRef<ForegroundPoller<T> | null>(null);
  const latest = useRef(state);
  latest.current = state;
  useEffect(() => {
    const current = new ForegroundPoller(
      policy,
      load,
      (value) => setState({ scope, value }),
      terminal,
      latest.current?.scope === scope ? latest.current.value.data : null,
    );
    poller.current = current;
    current.start();
    return () => {
      current.dispose();
      if (poller.current === current) poller.current = null;
    };
  }, [policy, scope, load, terminal]);
  const refresh = useCallback(() => poller.current?.refresh(), []),
    refreshAfterChange = useCallback(
      () => poller.current?.refreshAfterChange(),
      [],
    ),
    blockAccess = useCallback(() => poller.current?.blockAccess(), []);
  return {
    ...(state?.scope === scope
      ? state.value
      : { data: null, busy: true, failure: null }),
    refresh,
    refreshAfterChange,
    blockAccess,
  };
}
