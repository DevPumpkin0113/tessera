import { useEffect, useState } from "react";
import { IconPlus } from "@tabler/icons-react";
import { RIGHT_CLICK_MODES } from "../editor/settings";
import { t } from "../i18n";
import { BarButton } from "./BarButton";
import { commandEntries, commandTitle } from "./menus";
import { useContextMenu } from "./useContextMenu";
import { useEditor } from "./useEditor";

/** 측정값은 매 프레임 바뀌므로 상태 변경과 따로 이 간격으로 다시 읽는다. */
const STATS_REFRESH_MS = 250;
/** 그리기 측정값은 개발 빌드에서만 보인다. 릴리즈의 성능 측정은 `--bench`가 터미널에 낸다. */
const SHOW_STATS = import.meta.env.DEV;

/**
 * 아래 상태 막대: 그림 크기, 커서 좌표, 프레임, 레이어, 우클릭 동작, 알림.
 * 도구 이름과 배율은 위 도구 옵션 줄에 있어 여기 두지 않는다.
 * 프레임이 하나면 프레임 줄을 두지 않고 여기에 프레임 추가 단추를 둔다.
 */
export function StatusBar() {
  const editor = useEditor();
  const openContextMenu = useContextMenu();
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!SHOW_STATS) return;
    const timer = setInterval(
      () => setTick((tick) => tick + 1),
      STATS_REFRESH_MS,
    );
    return () => clearInterval(timer);
  }, []);

  const { document } = editor;
  const s = editor.stats.summary();
  const notice = editor.notice;
  return (
    <div className="status-bar">
      <span>
        {t("status.size", { width: document.width, height: document.height })}
      </span>
      <span className="status-cursor">
        {editor.hover ? `${editor.hover.x}, ${editor.hover.y}` : "–"}
      </span>
      <span className="status-frame">
        {t("status.frame", {
          current: document.activeFrame + 1,
          total: document.frames.length,
        })}
        {document.frames.length === 1 && (
          <BarButton
            title={commandTitle(editor, "frame.new")}
            onClick={() => editor.addFrame()}
          >
            <IconPlus size={12} />
          </BarButton>
        )}
      </span>
      <span>{t("status.layer", { name: document.layer.name })}</span>
      <button
        type="button"
        className="status-button"
        title={t("settings.rightClick")}
        onMouseDown={(event) => event.preventDefault()}
        onClick={(event) =>
          openContextMenu(event, (current) =>
            commandEntries(
              current,
              RIGHT_CLICK_MODES.map((mode) => `rightClick.${mode}` as const),
            ),
          )
        }
      >
        {t("status.rightClick", {
          mode: t(`rightClick.${editor.appSettings.rightClick}`),
        })}
      </button>
      <span className="status-end">
        {notice && (
          <span
            key={notice.id}
            className={`status-notice ${notice.warning ? "warning" : ""}`}
            role="status"
          >
            {notice.text}
          </span>
        )}
        {SHOW_STATS && (
          <span className="status-stats">
            {s.fps.toFixed(0)} fps, worst {s.worstIntervalMs.toFixed(1)} ms ·
            paint {s.avgPaintMs.toFixed(2)} ms
          </span>
        )}
      </span>
    </div>
  );
}
