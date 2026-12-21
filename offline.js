import { useEffect, useState } from "react";

export function useOffline() {
  const [status, setStatus] = useState("Preparing offline access…");
  useEffect(() => {
    if (!import.meta.env.PROD) {
      setStatus("Offline access is available in the production build.");
      return;
    }
    const unavailable = () =>
      setStatus(
        "Offline access unavailable. Use HTTPS or localhost and allow site storage.",
      );
    if (!("serviceWorker" in navigator)) return unavailable();
    navigator.serviceWorker
      .register("./sw.js", { scope: "./" })
      .then((reg) => {
        const worker = reg.installing || reg.waiting;
        if (worker)
          worker.addEventListener("statechange", () => {
            if (worker.state === "redundant" && !reg.active) unavailable();
          });
        return navigator.serviceWorker.ready;
      })
      .then(() =>
        setStatus(
          "Offline ready. Reopen this editor in the same browser without a connection.",
        ),
      )
      .catch(unavailable);
  }, []);
  return status;
}
