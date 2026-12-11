/**
 * The browser's back button (and the iPhone's swipe back) inside the app.
 *
 * The app is one page, so without help a back press leaves bunnyland.app altogether, even in the
 * middle of a quiz. The app adds one history entry while it is away from Home (see app.tsx), so a
 * back press stays in the app. A screen that is playing registers here what back should do there,
 * like opening "Stop the quiz?". With nothing registered, back goes to Home.
 */
import { useEffect, useRef } from 'preact/hooks';

/** Newest last: the last one registered answers the back press. */
const handlers: (() => void)[] = [];

/** Some screen will answer a back press itself. */
export const hasBackHandler = () => handlers.length > 0;

/** Answers a back press with the newest handler. False if there is none. */
export function handleBack(): boolean {
  const h = handlers[handlers.length - 1];
  if (!h) return false;
  h();
  return true;
}

/**
 * While mounted and `on`, a back press calls `handler` instead of going to Home. Turning `on`
 * from false to true puts it in front of handlers registered earlier, so a dialog opened over a
 * screen can claim the back press from the screen under it.
 */
export function useBack(handler: () => void, on = true) {
  const latest = useRef(handler);
  latest.current = handler;
  useEffect(() => {
    if (!on) return;
    const h = () => latest.current();
    handlers.push(h);
    return () => {
      const i = handlers.lastIndexOf(h);
      if (i >= 0) handlers.splice(i, 1);
    };
  }, [on]);
}
