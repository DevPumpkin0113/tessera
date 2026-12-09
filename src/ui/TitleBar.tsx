import { useEffect, useState } from "react";
import { IconCopy, IconMinus, IconSquare, IconX } from "@tabler/icons-react";
import appIcon from "../assets/app-icon.png";
import {
  controlWindow,
  watchMaximized,
  type WindowAction,
} from "../editor/platform";
import { t } from "../i18n";
import { MenuBar } from "./MenuBar";
import { useEditor } from "./useEditor";

const DEV_BUILD = import.meta.env.DEV;

/** 커스텀 타이틀바. 빈 곳을 끌면 창이 움직이고, 두 번 누르면 최대화·복원된다. */
export function TitleBar() {
  const editor = useEditor();
  const [maximized, setMaximized] = useState(false);
  useEffect(() => watchMaximized(setMaximized), []);

  const control = (action: WindowAction) => () => void controlWindow(action);

  return (
    <header className="title-bar">
      <div className="title-app" data-tauri-drag-region>
        <img
          src={appIcon}
          alt=""
          className={DEV_BUILD ? "dev-icon" : undefined}
        />
        {DEV_BUILD && <span className="dev-badge">dev</span>}
      </div>
      <MenuBar />
      <div className="title-drag" data-tauri-drag-region>
        <span className="title-name" data-tauri-drag-region>
          {editor.displayName}
          {editor.modified ? "*" : ""}
        </span>
      </div>
      <div className="window-controls">
        <button
          type="button"
          aria-label={t("window.minimize")}
          onClick={control("minimize")}
        >
          <IconMinus size={14} />
        </button>
        <button
          type="button"
          aria-label={t(maximized ? "window.restore" : "window.maximize")}
          onClick={control("toggleMaximize")}
        >
          {maximized ? <IconCopy size={13} /> : <IconSquare size={12} />}
        </button>
        <button
          type="button"
          aria-label={t("window.close")}
          className="window-close"
          onClick={control("close")}
        >
          <IconX size={15} />
        </button>
      </div>
    </header>
  );
}
