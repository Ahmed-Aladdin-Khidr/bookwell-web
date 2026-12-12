import { useEffect, useRef, useState } from "react";
import { QueuePoller, type QueueSnapshot } from "./poller";
const neverTerminal = () => false;
export function useLiveQueue<T>(
  scope: string,
  load: (signal: AbortSignal) => Promise<T>,
  terminal: (data: T) => boolean = neverTerminal,
) {
  const [state, setState] = useState<{
      scope: string;
      value: QueueSnapshot<T>;
    } | null>(null),
    poller = useRef<QueuePoller<T> | null>(null);
  const latest = useRef(state);
  latest.current = state;
  useEffect(() => {
    const current = new QueuePoller(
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
  }, [scope, load, terminal]);
  return {
    ...(state?.scope === scope
      ? state.value
      : { data: null, busy: true, failure: null }),
    refresh: () => poller.current?.refresh(),
  };
}
