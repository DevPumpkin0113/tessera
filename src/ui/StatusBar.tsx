import { useEffect, useState } from "react";
import { TOOL_LABELS } from "../editor/editor";
import { useEditor } from "./useEditor";

/** 측정값은 매 프레임 바뀌므로 상태 변경과 따로 이 간격으로 다시 읽는다. */
const STATS_REFRESH_MS = 250;

export function StatusBar() {
  const editor = useEditor();
  const [, setTick] = useState(0);
  useEffect(() => {
    const timer = setInterval(
      () => setTick((tick) => tick + 1),
      STATS_REFRESH_MS,
    );
    return () => clearInterval(timer);
  }, []);

  const s = editor.stats.summary();
  const cursor = editor.hover ? `${editor.hover.x}, ${editor.hover.y}` : "-";
  const scale = window.devicePixelRatio.toFixed(2);
  return (
    <div className="status-bar">
      {editor.document.width}×{editor.document.height} |{" "}
      {TOOL_LABELS[editor.tool]} | cursor {cursor} | zoom {editor.viewport.zoom}
      x (scale {scale}) | {s.fps.toFixed(0)} fps, worst{" "}
      {s.worstIntervalMs.toFixed(1)} ms | paint {s.avgPaintMs.toFixed(2)} ms
      avg, {s.worstPaintMs.toFixed(2)} ms worst
    </div>
  );
}
