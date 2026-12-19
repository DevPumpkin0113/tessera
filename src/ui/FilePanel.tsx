import { useLayoutEffect, useRef, useState } from "react";
import {
  IconChevronDown,
  IconChevronRight,
  IconFilePlus,
  IconFilter,
  IconFolder,
  IconFolderPlus,
  IconFolderOpen,
  IconPhoto,
  IconStack2,
  IconX,
} from "@tabler/icons-react";
import { type Editor } from "../editor/editor";
import { fileName, isSpritePath, type FolderEntry } from "../editor/platform";
import { baseNameLength, filterEntries } from "../editor/projectFiles";
import { t } from "../i18n";
import { BarButton } from "./BarButton";
import { commandLabel } from "../editor/commands";
import { commandTitle, type MenuEntry } from "./menus";
import { useEditor } from "./useEditor";
import { useContextMenu } from "./useContextMenu";
import { Button } from "./controls/Button";
import { TextField } from "./controls/TextField";

/** 줄 안에서 이름을 받는 중인 것. 새 폴더는 부모 폴더 줄 바로 아래에 입력 줄을 둔다. */
type Editing =
  | { readonly kind: "rename"; readonly path: string }
  | {
      readonly kind: "newFolder";
      readonly parent: string;
      /** 부모의 폴더 기준 경로. 프로젝트 폴더 자체면 `""`. */
      readonly parentRelative: string;
    };

/**
 * 왼쪽 프로젝트 파일 패널. 폴더를 접고 펼친다.
 * 파일은 VS Code처럼 한 번 누르면 미리보기 탭, 두 번 누르면 고정 탭으로 연다.
 * 우클릭하면 열기·새로 만들기·경로 복사·이름 바꾸기·삭제 패널이 뜬다.
 */
export function FilePanel() {
  const editor = useEditor();
  const openContextMenu = useContextMenu();
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const [editing, setEditing] = useState<Editing | null>(null);
  const project = editor.project;
  if (!project) return <EmptyFilePanel />;
  const openPaths = new Set(
    editor.tabs.flatMap((tab) => (tab.path ? [tab.path] : [])),
  );
  const modifiedPaths = new Set(
    editor.tabs.flatMap((tab) =>
      tab.path && editor.tabModified(tab) ? [tab.path] : [],
    ),
  );
  const toggle = (entry: FolderEntry) =>
    setCollapsed((current) => {
      const next = new Set(current);
      if (!next.delete(entry.relative)) next.add(entry.relative);
      return next;
    });
  const hidden = (entry: FolderEntry) =>
    [...collapsed].some((dir) => entry.relative.startsWith(`${dir}/`));
  const startNewFolder = (parent: string, parentRelative: string) => {
    // 접힌 폴더에 만들면 입력 줄이 보이도록 펼친다.
    setCollapsed((current) => {
      const next = new Set(current);
      next.delete(parentRelative);
      return next;
    });
    setEditing({ kind: "newFolder", parent, parentRelative });
  };
  const actions: EntryActions = {
    rename: (path) => setEditing({ kind: "rename", path }),
    newFolder: startNewFolder,
  };
  const separator = project.root.includes("\\") ? "\\" : "/";
  const relativeText = (relative: string) =>
    relative.replaceAll("/", separator);

  const newFolderRow = (parentRelative: string, depth: number) =>
    editing?.kind === "newFolder" &&
    editing.parentRelative === parentRelative && (
      <div
        key="new-folder"
        className="file-item editing"
        style={{ paddingLeft: rowIndent(depth) }}
      >
        <IconChevronRight size={12} className="file-chevron-space" />
        <IconFolder size={14} />
        <EntryNameInput
          initial=""
          selectLength={0}
          onDone={(name) => {
            setEditing(null);
            if (name !== null && name.trim() !== "")
              void editor.createFolder(editing.parent, name);
          }}
        />
      </div>
    );

  return (
    <aside className="file-panel" aria-label={t("files.title")}>
      <div className="file-panel-header">
        <span className="file-panel-title" title={project.root}>
          {fileName(project.root) || project.root}
        </span>
        <BarButton
          title={t("files.newSprite")}
          onClick={() => editor.openNewSprite(project.root)}
        >
          <IconFilePlus size={14} />
        </BarButton>
        <BarButton
          title={t("files.newFolder")}
          onClick={() => startNewFolder(project.root, "")}
        >
          <IconFolderPlus size={14} />
        </BarButton>
        <BarButton
          title={t("files.spritesOnly")}
          active={editor.spritesOnly}
          onClick={() => editor.toggleSpritesOnly()}
        >
          <IconFilter size={14} />
        </BarButton>
        <BarButton
          title={commandTitle(editor, "view.filePanel")}
          onClick={() => editor.toggleFilePanel()}
        >
          <IconX size={14} />
        </BarButton>
      </div>
      <div
        className="file-list"
        role="tree"
        onContextMenu={(event) =>
          openContextMenu(event, (current) =>
            folderMenu(current, project.root, "", relativeText, actions),
          )
        }
      >
        {newFolderRow("", 0)}
        {(editor.spritesOnly
          ? filterEntries(project.listing.entries, isSpritePath)
          : project.listing.entries
        )
          .filter((entry) => !hidden(entry))
          .map((entry) => {
            const depth = entry.relative.split("/").length - 1;
            const name = entry.relative.split("/").pop() ?? "";
            const active = entry.path === editor.path;
            const renaming =
              editing?.kind === "rename" && editing.path === entry.path;
            const Chevron = collapsed.has(entry.relative)
              ? IconChevronRight
              : IconChevronDown;
            const row = (
              <div
                key={entry.relative}
                role="treeitem"
                aria-selected={active}
                className={`file-item ${active ? "active" : ""} ${openPaths.has(entry.path) ? "open" : ""} ${renaming ? "editing" : ""}`}
                style={{ paddingLeft: rowIndent(depth) }}
                title={entry.relative}
                onMouseDown={(event) => {
                  // 이름 입력란은 초점을 받아야 한다.
                  if (!renaming) event.preventDefault();
                }}
                onClick={() => {
                  if (renaming) return;
                  if (entry.isDir) toggle(entry);
                  else void editor.openProjectFile(entry.path, true);
                }}
                onDoubleClick={() => {
                  if (!entry.isDir && !renaming)
                    void editor.openProjectFile(entry.path);
                }}
                onContextMenu={(event) => {
                  if (renaming) return;
                  openContextMenu(event, (current) =>
                    entry.isDir
                      ? folderMenu(
                          current,
                          entry.path,
                          entry.relative,
                          relativeText,
                          actions,
                          true,
                        )
                      : fileMenu(current, entry, relativeText, actions),
                  );
                }}
              >
                {entry.isDir ? (
                  <>
                    <Chevron size={12} />
                    <IconFolder size={14} />
                  </>
                ) : isSpritePath(entry.path) ? (
                  <IconStack2 size={14} className="file-icon sprite" />
                ) : (
                  <IconPhoto size={14} className="file-icon image" />
                )}
                {renaming ? (
                  <EntryNameInput
                    initial={name}
                    selectLength={baseNameLength(name, entry.isDir)}
                    onDone={(next) => {
                      setEditing(null);
                      if (next !== null && next.trim() !== name)
                        void editor.renameEntry(entry.path, next);
                    }}
                  />
                ) : (
                  <span className="file-name">{name}</span>
                )}
                {modifiedPaths.has(entry.path) && !renaming && (
                  <span className="file-modified" aria-hidden="true">
                    ●
                  </span>
                )}
              </div>
            );
            return entry.isDir
              ? [row, newFolderRow(entry.relative, depth + 1)]
              : row;
          })}
        {project.listing.truncated && (
          <div className="file-note">{t("files.truncated")}</div>
        )}
      </div>
    </aside>
  );
}

/** 목록 줄의 왼쪽 들여쓰기(px). */
function rowIndent(depth: number): number {
  return 6 + depth * 12;
}

interface EntryActions {
  rename: (path: string) => void;
  newFolder: (parent: string, parentRelative: string) => void;
}

/** 경로를 다루는 공통 항목: 탐색기에서 보기, 경로 복사. */
function pathEntries(
  editor: Editor,
  path: string,
  relative: string,
  relativeText: (relative: string) => string,
): MenuEntry[] {
  return [
    {
      key: "files.reveal",
      label: t("files.reveal"),
      dimmed: false,
      run: () => editor.revealPath(path),
    },
    {
      key: "files.copyPath",
      label: t("files.copyPath"),
      dimmed: false,
      run: () => editor.copyText(path),
    },
    {
      key: "files.copyRelativePath",
      label: t("files.copyRelativePath"),
      // 프로젝트 폴더 자체의 상대 경로는 비어 있다.
      dimmed: relative === "",
      run: () => {
        if (relative !== "") editor.copyText(relativeText(relative));
      },
    },
  ];
}

/** 이름 바꾸기·삭제. 프로젝트 폴더 자체에는 두지 않는다. */
function changeEntries(
  editor: Editor,
  path: string,
  actions: EntryActions,
): MenuEntry[] {
  return [
    {
      key: "files.rename",
      label: t("menu.rename"),
      dimmed: false,
      run: () => actions.rename(path),
    },
    {
      key: "files.delete",
      label: t("files.delete"),
      dimmed: false,
      run: () => void editor.trashEntry(path),
    },
  ];
}

function fileMenu(
  editor: Editor,
  entry: FolderEntry,
  relativeText: (relative: string) => string,
  actions: EntryActions,
): MenuEntry[] {
  return [
    {
      key: "files.open",
      label: t("files.open"),
      dimmed: false,
      run: () => void editor.openProjectFile(entry.path),
    },
    "separator",
    ...pathEntries(editor, entry.path, entry.relative, relativeText),
    "separator",
    ...changeEntries(editor, entry.path, actions),
  ];
}

/** 폴더 줄이나 목록 빈 곳(프로젝트 폴더 자체, `changeable` 아님)의 우클릭 패널. */
function folderMenu(
  editor: Editor,
  path: string,
  relative: string,
  relativeText: (relative: string) => string,
  actions: EntryActions,
  changeable = false,
): MenuEntry[] {
  return [
    {
      key: "files.newSprite",
      label: t("files.newSprite"),
      dimmed: false,
      run: () => editor.openNewSprite(path),
    },
    {
      key: "files.newFolder",
      label: t("files.newFolder"),
      dimmed: false,
      run: () => actions.newFolder(path, relative),
    },
    "separator",
    ...pathEntries(editor, path, relative, relativeText),
    ...(changeable
      ? ["separator" as const, ...changeEntries(editor, path, actions)]
      : []),
  ];
}

/**
 * 목록 줄 안의 이름 입력란. Enter나 초점을 잃으면 그 이름으로, Esc면 `null`로 끝낸다.
 * 처음에는 확장자 앞까지(`selectLength`)를 골라 둔다.
 */
function EntryNameInput({
  initial,
  selectLength,
  onDone,
}: {
  initial: string;
  selectLength: number;
  onDone: (name: string | null) => void;
}) {
  const finished = useRef(false);
  const inputRef = useRef<HTMLInputElement>(null);
  // autoFocus는 입력란 끝에 커서를 두므로, 붙은 뒤 직접 초점을 주고 이름 부분을 고른다.
  useLayoutEffect(() => {
    const input = inputRef.current!;
    input.focus();
    input.setSelectionRange(0, selectLength);
    // 처음 붙을 때 한 번만.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const finish = (name: string | null) => {
    if (finished.current) return;
    finished.current = true;
    onDone(name);
  };
  return (
    <TextField
      className="file-name-input"
      aria-label={t("files.name")}
      ref={inputRef}
      defaultValue={initial}
      onBlur={(event) => finish(event.target.value)}
      onKeyDown={(event) => {
        // 편집기 단축키(Delete, 숫자 키 등)로 가지 않게 한다.
        event.stopPropagation();
        if (event.key === "Enter") finish(event.currentTarget.value);
        if (event.key === "Escape") finish(null);
      }}
    />
  );
}

/** 프로젝트를 열지 않았을 때의 파일 패널. 폴더 열기 단추만 둔다. */
function EmptyFilePanel() {
  const editor = useEditor();
  return (
    <aside className="file-panel" aria-label={t("files.title")}>
      <div className="file-panel-header">
        <span className="file-panel-title">{t("files.title")}</span>
        <BarButton
          title={commandTitle(editor, "view.filePanel")}
          onClick={() => editor.toggleFilePanel()}
        >
          <IconX size={14} />
        </BarButton>
      </div>
      <div className="file-panel-empty">
        <Button
          title={commandTitle(editor, "file.openFolder")}
          onClick={() => void editor.openFolder()}
        >
          <IconFolderOpen size={14} />
          {commandLabel("file.openFolder")}
        </Button>
      </div>
    </aside>
  );
}
