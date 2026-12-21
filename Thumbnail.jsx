import React, { useEffect, useRef } from "react";

export default function Thumbnail({ doc, number, active, onClick }) {
  const ref = useRef(null);
  useEffect(() => {
    let cancelled = false,
      task;
    doc
      .getPage(number)
      .then((p) => {
        if (cancelled) return;
        const canvas = ref.current;
        const viewport = p.getViewport({
          scale: 224 / p.getViewport({ scale: 1 }).width,
        });
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        task = p.render({ canvasContext: canvas.getContext("2d"), viewport });
        return task.promise;
      })
      .catch(() => {
        if (!cancelled) ref.current.hidden = true;
      });
    return () => {
      cancelled = true;
      task?.cancel();
    };
  }, [doc, number]);
  useEffect(() => {
    if (active) ref.current.parentElement.scrollIntoView({ block: "nearest" });
  }, [active]);
  return (
    <button
      aria-label={"Go to page " + number}
      aria-current={active ? "page" : undefined}
      className={active ? "on" : ""}
      onClick={onClick}
    >
      <canvas ref={ref} aria-hidden="true" />
      {number}
    </button>
  );
}
