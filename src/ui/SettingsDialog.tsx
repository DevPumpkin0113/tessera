import { useEffect, useRef } from "react";
import { type CommandId, commandLabel, COMMANDS } from "../editor/commands";
import { RIGHT_CLICK_MODES, type RightClickMode } from "../editor/settings";
import { type Language, LANGUAGES, type MessageKey, t } from "../i18n";
import { Dialog } from "./controls/Dialog";
import { Dropdown } from "./controls/Dropdown";
import { UpdateSection } from "./UpdateSection";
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
    <Dialog
      title={t("settings.title")}
      className="settings-dialog"
      onClose={() => editor.closeSettings()}
      footer={
        <button
          ref={closeRef}
          type="button"
          className="primary"
          onClick={() => editor.closeSettings()}
        >
          {t("settings.close")}
        </button>
      }
    >
      <div className="field">
        <span>{t("settings.language")}</span>
        <Dropdown<Language>
          label={t("settings.language")}
          value={appSettings.language}
          options={LANGUAGES.map((language) => ({
            value: language,
            label: commandLabel(`language.${language}`),
          }))}
          onChange={(language) => editor.setLanguage(language)}
        />
      </div>
      <div className="field">
        <span>{t("settings.rightClick")}</span>
        <Dropdown<RightClickMode>
          label={t("settings.rightClick")}
          value={appSettings.rightClick}
          options={RIGHT_CLICK_MODES.map((mode) => ({
            value: mode,
            label: t(`rightClick.${mode}`),
          }))}
          onChange={(mode) => editor.setRightClickMode(mode)}
        />
      </div>
      {editor.update && (
        <>
          <h3>{t("settings.app")}</h3>
          <UpdateSection />
        </>
      )}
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
    </Dialog>
  );
}
