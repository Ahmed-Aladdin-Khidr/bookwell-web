import {
  ForegroundPoller,
  type PollingSnapshot,
} from "../../../core/polling/foreground-poller";
export type QueueSnapshot<T> = PollingSnapshot<T>;
export const queuePollingPolicy = {
  screen: "queue",
  initialAction: "view_queue",
  refreshAction: "refresh_queue",
  intervalMs: 15000,
} as const;
export class QueuePoller<T> extends ForegroundPoller<T> {
  constructor(
    load: (signal: AbortSignal) => Promise<T>,
    emit: (state: QueueSnapshot<T>) => void,
    terminal: (data: T) => boolean = () => false,
    initialData: T | null = null,
  ) {
    super(queuePollingPolicy, load, emit, terminal, initialData);
  }
}
