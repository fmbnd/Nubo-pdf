import { useLocale } from "./locale";
import React, { useEffect, useRef } from "react";

export default function Thumbnail({ doc, number, active, onClick }) {
  const { t } = useLocale();
  const ref = useRef(null);
  useEffect(() => {
    let cancelled = false,
      task;
    const canvas = ref.current;
    canvas.hidden = false;
    canvas.width = 112;
    canvas.height = 146;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (cancelled || !entry.isIntersecting) return;
        observer.disconnect();
        doc
          .getPage(number)
          .then((p) => {
            if (cancelled) return;
            const { width, height } = p.getViewport({ scale: 1 });
            const viewport = p.getViewport({
              scale: Math.min(224 / width, 448 / height),
            });
            canvas.width = Math.max(1, Math.ceil(viewport.width));
            canvas.height = Math.max(1, Math.ceil(viewport.height));
            task = p.render({
              canvasContext: canvas.getContext("2d"),
              viewport,
            });
            return task.promise;
          })
          .catch(() => {
            if (!cancelled) ref.current.hidden = true;
          });
      },
      { root: canvas.closest("aside"), rootMargin: "180px 0px" },
    );
    observer.observe(canvas);
    return () => {
      observer.disconnect();
      cancelled = true;
      task?.cancel();
    };
  }, [doc, number]);
  useEffect(() => {
    if (active) ref.current.parentElement.scrollIntoView({ block: "nearest" });
  }, [active]);
  return (
    <button
      aria-label={t("Go to page {n}", { n: number })}
      aria-current={active ? "page" : undefined}
      className={active ? "on" : ""}
      onClick={onClick}
    >
      <canvas ref={ref} aria-hidden="true" />
      {number}
    </button>
  );
}
