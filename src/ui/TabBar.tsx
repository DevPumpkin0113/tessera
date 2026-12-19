import { IconPlus, IconX } from "@tabler/icons-react";
import { BarButton } from "./BarButton";
import { MouseButton } from "../editor/editor";
import { commandTitle } from "./menus";
import { useEditor } from "./useEditor";

/** 캔버스 위의 열린 문서 탭. 가운데 버튼으로 눌러도 닫힌다. 미리보기 탭은 기울여 쓰고 두 번 누르면 고정된다. */
export function TabBar() {
  const editor = useEditor();
  return (
    <div className="tab-bar" role="tablist">
      {editor.tabs.map((tab) => {
        const active = tab.id === editor.activeTabId;
        const name = editor.tabName(tab);
        return (
          <div
            key={tab.id}
            role="tab"
            aria-selected={active}
            className={`doc-tab ${active ? "active" : ""} ${tab.preview ? "preview" : ""}`}
            title={tab.path ?? name}
            onMouseDown={(event) => {
              event.preventDefault();
              if (event.button === MouseButton.Left) editor.selectTab(tab.id);
            }}
            onDoubleClick={() => editor.pinTab(tab.id)}
            onAuxClick={(event) => {
              if (event.button === MouseButton.Middle) {
                void editor.closeTab(tab.id);
              }
            }}
          >
            <span className="doc-tab-name">{name}</span>
            {editor.tabModified(tab) && (
              <span className="doc-tab-modified" aria-hidden="true">
                ●
              </span>
            )}
            <button
              type="button"
              className="doc-tab-close"
              title={commandTitle(editor, "file.close")}
              aria-label={commandTitle(editor, "file.close")}
              onMouseDown={(event) => event.stopPropagation()}
              onClick={() => void editor.closeTab(tab.id)}
            >
              <IconX size={12} />
            </button>
          </div>
        );
      })}
      <span className="tab-bar-new">
        <BarButton
          title={commandTitle(editor, "file.new")}
          onClick={() => editor.run("file.new")}
        >
          <IconPlus size={14} />
        </BarButton>
      </span>
    </div>
  );
}
