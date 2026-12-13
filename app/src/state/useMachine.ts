import { useCallback, useRef, useState } from 'react';

export type Reducer<S, E> = (state: S, event: E) => S;

/**
 * Runs one of the pure state machines in this folder inside a component.
 *
 * `send` applies the event synchronously and returns true only if the state changed, so an
 * event that isn't allowed in the current state is a no-op. Handlers use that as their guard:
 *
 *   if (!send({ type: 'STOP' })) return;   // not recording, or already stopping
 *
 * `stateRef` always holds the latest state, for async code that outlives a render.
 */
export function useMachine<S, E>(reducer: Reducer<S, E>, initial: S | (() => S)) {
  const [state, setState] = useState(initial);
  const stateRef = useRef(state);
  const send = useCallback(
    (event: E): boolean => {
      const next = reducer(stateRef.current, event);
      if (next === stateRef.current) return false;
      stateRef.current = next;
      setState(next);
      return true;
    },
    [reducer]
  );
  return [state, send, stateRef] as const;
}
