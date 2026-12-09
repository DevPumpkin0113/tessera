import { useState } from "react";
import {
  IconChevronDown,
  IconChevronRight,
  IconFolder,
  IconPhoto,
  IconX,
} from "@tabler/icons-react";
import { fileName, type FolderEntry } from "../editor/platform";
import { t } from "../i18n";
import { BarButton } from "./BarButton";
import { commandTitle } from "./menus";
import { useEditor } from "./useEditor";

/** 왼쪽 프로젝트 파일 패널. 폴더를 접고 펼치며, 파일을 누르면 탭으로 연다. */
export function FilePanel() {
  const editor = useEditor();
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const project = editor.project;
  if (!project) return null;
  const openPaths = new Set(
    editor.tabs.flatMap((tab) => (tab.path ? [tab.path] : [])),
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
          <IconX size={14} stroke={1.75} />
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
                    : void editor.openProjectFile(entry.path)
                }
              >
                {entry.isDir ? (
                  <>
                    <Chevron size={12} stroke={2} />
                    <IconFolder size={14} stroke={1.75} />
                  </>
                ) : (
                  <IconPhoto size={14} stroke={1.75} className="file-icon" />
                )}
                <span className="file-name">{name}</span>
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
