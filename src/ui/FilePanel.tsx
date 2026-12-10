import { useState } from "react";
import {
  IconChevronDown,
  IconChevronRight,
  IconFolder,
  IconFolderOpen,
  IconPhoto,
  IconStack2,
  IconX,
} from "@tabler/icons-react";
import { fileName, isSpritePath, type FolderEntry } from "../editor/platform";
import { t } from "../i18n";
import { BarButton } from "./BarButton";
import { commandLabel } from "../editor/commands";
import { commandTitle } from "./menus";
import { useEditor } from "./useEditor";
import { Button } from "./controls/Button";

/**
 * 왼쪽 프로젝트 파일 패널. 폴더를 접고 펼친다.
 * 파일은 VS Code처럼 한 번 누르면 미리보기 탭, 두 번 누르면 고정 탭으로 연다.
 */
export function FilePanel() {
  const editor = useEditor();
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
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
  return (
    <aside className="file-panel" aria-label={t("files.title")}>
      <div className="file-panel-header">
        <span className="file-panel-title" title={project.root}>
          {fileName(project.root) || project.root}
        </span>
        <BarButton
          title={commandTitle(editor, "view.filePanel")}
          onClick={() => editor.toggleFilePanel()}
        >
          <IconX size={14} />
        </BarButton>
      </div>
      <div className="file-list" role="tree">
        {project.listing.entries
          .filter((entry) => !hidden(entry))
          .map((entry) => {
            const depth = entry.relative.split("/").length - 1;
            const name = entry.relative.split("/").pop();
            const active = entry.path === editor.path;
            const Chevron = collapsed.has(entry.relative)
              ? IconChevronRight
              : IconChevronDown;
            return (
              <div
                key={entry.relative}
                role="treeitem"
                aria-selected={active}
                className={`file-item ${active ? "active" : ""} ${openPaths.has(entry.path) ? "open" : ""}`}
                style={{ paddingLeft: 6 + depth * 12 }}
                title={entry.relative}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() =>
                  entry.isDir
                    ? toggle(entry)
                    : void editor.openProjectFile(entry.path, true)
                }
                onDoubleClick={() => {
                  if (!entry.isDir) void editor.openProjectFile(entry.path);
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
                <span className="file-name">{name}</span>
                {modifiedPaths.has(entry.path) && (
                  <span className="file-modified" aria-hidden="true">
                    ●
                  </span>
                )}
              </div>
            );
          })}
        {project.listing.truncated && (
          <div className="file-note">{t("files.truncated")}</div>
        )}
      </div>
    </aside>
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
