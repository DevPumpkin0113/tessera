import { useEffect, useRef, useState } from "react";
import { IconFileSettings, IconSearch } from "@tabler/icons-react";
import { type CommandId, commandLabel, COMMANDS } from "../editor/commands";
import { RIGHT_CLICK_MODES, type RightClickMode } from "../editor/settings";
import { type Language, LANGUAGES, type MessageKey, t } from "../i18n";
import { Dialog } from "./controls/Dialog";
import { Dropdown } from "./controls/Dropdown";
import { TextField } from "./controls/TextField";
import { UpdateSection } from "./UpdateSection";
import { useEditor } from "./useEditor";
import { Button } from "./controls/Button";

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

const PAGES = ["general", "shortcuts", "app"] as const;
type Page = (typeof PAGES)[number];

const PAGE_TITLES: Record<Page, MessageKey> = {
  general: "settings.general",
  shortcuts: "settings.shortcuts",
  app: "settings.app",
};

function commandGroups(): [string, CommandId[]][] {
  const groups = new Map<string, CommandId[]>();
  for (const id of Object.keys(COMMANDS) as CommandId[]) {
    if (HIDDEN_COMMANDS.has(id)) continue;
    const group = id.split(".")[0]!;
    groups.set(group, [...(groups.get(group) ?? []), id]);
  }
  return [...groups];
}

function groupTitle(group: string): string {
  return t(GROUP_TITLES[group] ?? "settings.other");
}

/**
 * 앱 전체 설정과 단축키 목록. 왼쪽에서 쪽(일반·단축키·앱 정보)을 고른다.
 * 도구 옵션은 도구 옵션 줄에 둔다. 바꾼 값은 바로 적용되므로 확인 단추가 없다.
 */
export function SettingsDialog() {
  const editor = useEditor();
  const [page, setPage] = useState<Page>("general");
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
        <>
          {page === "shortcuts" && (
            <Button
              className="footer-start"
              disabled={!editor.keymapPath}
              onClick={() => editor.revealKeymap()}
            >
              <IconFileSettings size={14} />
              {t("settings.revealKeymap")}
            </Button>
          )}
          <Button ref={closeRef} onClick={() => editor.closeSettings()}>
            {t("settings.close")}
          </Button>
        </>
      }
    >
      <div className="settings-body">
        <nav className="settings-nav">
          {PAGES.map((id) => (
            <button
              key={id}
              type="button"
              className={`settings-nav-item ${page === id ? "active" : ""}`}
              aria-current={page === id ? "page" : undefined}
              onClick={() => setPage(id)}
            >
              {t(PAGE_TITLES[id])}
            </button>
          ))}
        </nav>
        <div className="settings-page">
          {page === "general" && <GeneralPage />}
          {page === "shortcuts" && <ShortcutsPage />}
          {page === "app" && <UpdateSection />}
        </div>
      </div>
    </Dialog>
  );
}

function GeneralPage() {
  const editor = useEditor();
  const { appSettings } = editor;
  return (
    <>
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
    </>
  );
}

/** 단축키 목록. 명령 이름이나 키 글자로 찾고, 묶음 단추로 좁힌다. */
function ShortcutsPage() {
  const editor = useEditor();
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState<string | null>(null);
  const groups = commandGroups();
  const needle = query.trim().toLowerCase();
  const shown = groups
    .filter(([name]) => group === null || name === group)
    .map(([name, ids]): [string, CommandId[]] => [
      name,
      ids.filter((id) => {
        if (!needle) return true;
        const text = [commandLabel(id), ...editor.keymap.labels(id)]
          .join(" ")
          .toLowerCase();
        return text.includes(needle);
      }),
    ])
    .filter(([, ids]) => ids.length > 0);

  return (
    <div className="shortcuts-page">
      <div className="shortcut-search">
        <IconSearch size={14} />
        <TextField
          aria-label={t("settings.searchShortcuts")}
          placeholder={t("settings.searchShortcuts")}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            // Esc는 먼저 찾는 글자를 지우고, 비어 있으면 대화상자를 닫는다.
            if (event.key === "Escape" && query) {
              event.stopPropagation();
              event.nativeEvent.stopImmediatePropagation();
              setQuery("");
            }
          }}
        />
      </div>
      <div className="shortcut-groups">
        {[null, ...groups.map(([name]) => name)].map((name) => (
          <button
            key={name ?? "all"}
            type="button"
            className={`chip ${group === name ? "active" : ""}`}
            onClick={() => setGroup(name)}
          >
            {name === null ? t("settings.allGroups") : groupTitle(name)}
          </button>
        ))}
      </div>
      <div className="shortcut-list">
        {shown.length === 0 && (
          <p className="shortcut-empty">{t("settings.noShortcuts")}</p>
        )}
        {shown.map(([name, ids]) => (
          <section key={name}>
            <h4>{groupTitle(name)}</h4>
            {ids.map((id) => (
              <div key={id} className="shortcut-row" title={id}>
                <span>{commandLabel(id)}</span>
                <span className="shortcut-keys">
                  {editor.keymap.labels(id).map((label) => (
                    <kbd key={label}>{label}</kbd>
                  ))}
                </span>
              </div>
            ))}
          </section>
        ))}
      </div>
    </div>
  );
}
