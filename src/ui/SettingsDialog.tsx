import { useEffect, useRef } from "react";
import { type CommandId, commandLabel, COMMANDS } from "../editor/commands";
import { RIGHT_CLICK_MODES, type RightClickMode } from "../editor/settings";
import { type Language, LANGUAGES, type MessageKey, t } from "../i18n";
import { useEditor } from "./useEditor";

/** 단축키 목록의 묶음 제목. 명령 ID의 앞부분(`file.` 등)으로 나눈다. */
const GROUP_TITLES: Record<string, MessageKey> = {
  file: "menu.file",
  edit: "menu.edit",
  view: "menu.view",
  tool: "menu.tools",
  brush: "settings.brush",
  color: "panel.color",
  layer: "menu.layer",
  frame: "menu.frame",
  rightClick: "settings.rightClick",
  language: "settings.language",
};

/** 부하 시험은 개발 빌드에만 있다(`menus.ts`). */
const HIDDEN_COMMANDS = new Set<CommandId>(
  import.meta.env.DEV ? [] : ["view.stress"],
);

function commandGroups(): [string, CommandId[]][] {
  const groups = new Map<string, CommandId[]>();
  for (const id of Object.keys(COMMANDS) as CommandId[]) {
    if (HIDDEN_COMMANDS.has(id)) continue;
    const group = id.split(".")[0]!;
    groups.set(group, [...(groups.get(group) ?? []), id]);
  }
  return [...groups];
}

/** 앱 전체 설정과 단축키 목록. 도구 옵션은 도구 옵션 줄에 둔다. */
export function SettingsDialog() {
  const editor = useEditor();
  const { appSettings } = editor;
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeRef.current?.focus();
  }, []);

  return (
    <div
      className="dialog-backdrop"
      onPointerDown={() => editor.closeSettings()}
    >
      <div
        className="dialog settings-dialog"
        role="dialog"
        aria-label={t("settings.title")}
        onPointerDown={(event) => event.stopPropagation()}
        onKeyDown={(event) => {
          if (event.key === "Escape") editor.closeSettings();
        }}
      >
        <h2>{t("settings.title")}</h2>
        <label className="field">
          <span>{t("settings.language")}</span>
          <select
            value={appSettings.language}
            onChange={(event) =>
              editor.setLanguage(event.target.value as Language)
            }
          >
            {LANGUAGES.map((language) => (
              <option key={language} value={language}>
                {commandLabel(`language.${language}`)}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>{t("settings.rightClick")}</span>
          <select
            value={appSettings.rightClick}
            onChange={(event) =>
              editor.setRightClickMode(event.target.value as RightClickMode)
            }
          >
            {RIGHT_CLICK_MODES.map((mode) => (
              <option key={mode} value={mode}>
                {t(`rightClick.${mode}`)}
              </option>
            ))}
          </select>
        </label>
        <h3>{t("settings.shortcuts")}</h3>
        <div className="shortcut-list">
          {commandGroups().map(([group, ids]) => (
            <section key={group}>
              <h4>{t(GROUP_TITLES[group] ?? "settings.other")}</h4>
              {ids.map((id) => (
                <div key={id} className="shortcut-row" title={id}>
                  <span>{commandLabel(id)}</span>
                  <span className="shortcut-keys">
                    {editor.keymap.labels(id).join(", ")}
                  </span>
                </div>
              ))}
            </section>
          ))}
        </div>
        <div className="dialog-footer">
          <button
            ref={closeRef}
            type="button"
            className="primary"
            onClick={() => editor.closeSettings()}
          >
            {t("settings.close")}
          </button>
        </div>
      </div>
    </div>
  );
}
