export interface ToggleState {
  readonly on: boolean;
  readonly request: number;
  readonly retry: boolean;
}

export const freshToggleState = (): ToggleState => ({
  on: false,
  request: 0,
  retry: false,
});

type ToggleEvent =
  | Readonly<{ type: "request"; on: boolean }>
  | Readonly<{ type: "failure"; request: number; on: boolean }>
  | Readonly<{ type: "success"; request: number }>
  | Readonly<{ type: "clear-retry" }>;

interface ToggleResult {
  readonly nextState: ToggleState;
  readonly change: boolean | undefined;
  readonly failed: "activation" | "shutdown" | undefined;
}

/** Replay Sound toggle requests and outcomes without DOM, audio, timers or animation. */
export const transitionToggle = (
  previous: Readonly<ToggleState>,
  event: ToggleEvent,
): ToggleResult => {
  if (event.type === "request") {
    const request = previous.request + 1;
    return {
      nextState: { on: event.on, request, retry: false },
      change: event.on,
      failed: undefined,
    };
  }
  if (event.type === "success")
    return { nextState: previous, change: undefined, failed: undefined };
  if (event.type === "clear-retry")
    return {
      nextState: { ...previous, retry: false },
      change: undefined,
      failed: undefined,
    };
  if (event.request !== previous.request)
    return { nextState: previous, change: undefined, failed: undefined };
  return {
    nextState: { ...previous, on: false, retry: event.on },
    change: event.on ? false : undefined,
    failed: event.on ? "activation" : "shutdown",
  };
};
