import { useForegroundPolling } from "../../../core/polling/use-foreground-polling";
import { queuePollingPolicy } from "./poller";
const neverTerminal = () => false;
export function useLiveQueue<T>(
  scope: string,
  load: (signal: AbortSignal) => Promise<T>,
  terminal: (data: T) => boolean = neverTerminal,
) {
  return useForegroundPolling(queuePollingPolicy, scope, load, terminal);
}
