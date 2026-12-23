import { useLayoutEffect, useRef } from "react";

// React removes the dialog element before its effect cleanup calls close().
// Remember the actual button even on browsers that don't focus pointer clicks.
export function useDialogTrigger(open, busy, reader) {
  const origin = useRef(null);
  useLayoutEffect(() => {
    if (open) {
      // A keyboard shortcut or a password prompt may have no clicked trigger.
      origin.current ??= document.activeElement;
    } else if (!busy && origin.current) {
      const button = origin.current;
      origin.current = null;
      const usable =
        button.isConnected &&
        button !== document.body &&
        !button.matches(":disabled, [hidden]");
      (usable ? button : reader.current)?.focus({ preventScroll: true });
    }
  }, [open, busy, reader]);
  return (show) => (event) => {
    origin.current = event?.currentTarget ?? document.activeElement;
    show();
  };
}
