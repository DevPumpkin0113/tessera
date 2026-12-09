import { useEffect, useState } from "react";
import { toolLabel } from "../editor/tools";
import { useEditor } from "./useEditor";
import { t } from "../i18n";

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
  const notice = editor.notice;
  return (
    <div className="status-bar">
      {notice && (
        <span
          key={notice.id}
          className={`status-notice ${notice.warning ? "warning" : ""}`}
          role="status"
        >
          {notice.text}
        </span>
      )}
      <span>
        {editor.document.width}×{editor.document.height}
      </span>
      <span>{editor.document.layer.name}</span>
      <span>
        {t("status.frame", {
          current: editor.document.activeFrame + 1,
          total: editor.document.frames.length,
        })}
      </span>
      <span>{toolLabel(editor.tool)}</span>
      <span>{cursor}</span>
      <span>
        {t("status.zoom", { percent: editor.viewport.zoom * 100, scale })}
      </span>
      <span className="status-stats">
        {s.fps.toFixed(0)} fps, worst {s.worstIntervalMs.toFixed(1)} ms · paint{" "}
        {s.avgPaintMs.toFixed(2)} ms
      </span>
    </div>
  );
}
