import { type ReactNode } from "react";
import { type EditorTool, TOOL_LABELS } from "../editor/editor";
import { useEditor } from "./useEditor";

const TOOL_KEYS: Record<EditorTool, string> = {
  pencil: "B",
  eraser: "E",
  eyedropper: "I",
};

export function Toolbar() {
  const editor = useEditor();
  return (
    <div className="toolbar">
      <ToolbarButton onClick={() => editor.run({ kind: "newSprite" })}>
        New
      </ToolbarButton>
      <ToolbarButton onClick={() => editor.run({ kind: "open" })}>
        Open
      </ToolbarButton>
      <ToolbarButton onClick={() => editor.run({ kind: "save" })}>
        Save
      </ToolbarButton>
      <Separator />
      {(Object.keys(TOOL_LABELS) as EditorTool[]).map((tool) => (
        <ToolbarButton
          key={tool}
          active={editor.tool === tool}
          onClick={() => editor.setTool(tool)}
        >
          {TOOL_LABELS[tool]} ({TOOL_KEYS[tool]})
        </ToolbarButton>
      ))}
      <Separator />
      <ToolbarButton dimmed={!editor.canUndo} onClick={() => editor.undo()}>
        Undo
      </ToolbarButton>
      <ToolbarButton dimmed={!editor.canRedo} onClick={() => editor.redo()}>
        Redo
      </ToolbarButton>
      <Separator />
      <ToolbarButton
        active={editor.showGrid}
        onClick={() => editor.toggleGrid()}
      >
        Grid
      </ToolbarButton>
      <ToolbarButton onClick={() => editor.zoomAtCenter(-1)}>-</ToolbarButton>
      <span className="zoom-label">{editor.viewport.zoom}x</span>
      <ToolbarButton onClick={() => editor.zoomAtCenter(1)}>+</ToolbarButton>
      <ToolbarButton onClick={() => editor.fitToArea()}>Fit</ToolbarButton>
      <Separator />
      {/* 측정용 기능. 단축키 없이 버튼과 `--bench`로만 쓴다. */}
      <ToolbarButton
        active={editor.stress !== null}
        onClick={() => editor.toggleStress()}
      >
        Stress
      </ToolbarButton>
    </div>
  );
}

function ToolbarButton({
  active = false,
  dimmed = false,
  onClick,
  children,
}: {
  active?: boolean;
  /** 지금 눌러도 아무 일이 없는 버튼(되돌릴 것이 없는 실행 취소 등)을 흐리게 그린다. */
  dimmed?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  const className = ["toolbar-button", active && "active", dimmed && "dimmed"]
    .filter(Boolean)
    .join(" ");
  return (
    // 버튼이 초점을 가져가면 Space가 버튼을 누르게 되므로 마우스로 눌러도 초점을 주지 않는다.
    <button
      type="button"
      className={className}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

function Separator() {
  return <div className="separator" />;
}
