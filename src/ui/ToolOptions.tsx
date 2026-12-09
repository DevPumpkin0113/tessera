import {
  IconCheck,
  IconGridDots,
  IconMinus,
  IconPlus,
  IconStack2,
  IconX,
  IconZoomScan,
} from "@tabler/icons-react";
import { MAX_TEXT_SIZE, MIN_TEXT_SIZE } from "../editor/text";
import { isSelectionTool, TOOL_LABELS } from "../editor/tools";
import { BarButton } from "./BarButton";
import { commandTitle } from "./menus";
import { useEditor } from "./useEditor";

/** 텍스트 도구에서 고를 수 있는 글꼴. 시스템에 깔린 글꼴 이름을 직접 적어도 된다. */
const TEXT_FONTS = [
  "monospace",
  "sans-serif",
  "serif",
  "Consolas",
  "Arial",
  "Malgun Gothic",
];

/** 메뉴 아래 줄. 지금 도구와 그 도구의 옵션, 오른쪽에 보기 조작. */
export function ToolOptions() {
  const editor = useEditor();
  return (
    <div className="tool-options">
      <span className="tool-name">{TOOL_LABELS[editor.tool]}</span>
      <div className="separator" />
      {editor.hasFloating ? <FloatingOptions /> : <CurrentToolOptions />}
      <div className="spacer" />
      <BarButton
        title={commandTitle(editor, "view.onionSkin")}
        active={editor.onionSkin}
        onClick={() => editor.toggleOnionSkin()}
      >
        <IconStack2 size={16} />
      </BarButton>
      <BarButton
        title={commandTitle(editor, "view.grid")}
        active={editor.showGrid}
        onClick={() => editor.toggleGrid()}
      >
        <IconGridDots size={16} />
      </BarButton>
      <div className="separator" />
      <BarButton
        title={commandTitle(editor, "view.zoomOut")}
        onClick={() => editor.zoomAtCenter(-1)}
      >
        <IconMinus size={14} />
      </BarButton>
      <span className="zoom-label">{editor.viewport.zoom * 100}%</span>
      <BarButton
        title={commandTitle(editor, "view.zoomIn")}
        onClick={() => editor.zoomAtCenter(1)}
      >
        <IconPlus size={14} />
      </BarButton>
      <BarButton
        title={commandTitle(editor, "view.fit")}
        onClick={() => editor.fitToArea()}
      >
        <IconZoomScan size={16} />
      </BarButton>
    </div>
  );
}

function FloatingOptions() {
  const editor = useEditor();
  return (
    <>
      <span className="hint">Drag to move.</span>
      <button
        type="button"
        className="text-button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => editor.run("edit.apply")}
      >
        <IconCheck size={14} /> Apply
      </button>
      <button
        type="button"
        className="text-button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => editor.run("edit.cancel")}
      >
        <IconX size={14} /> Cancel
      </button>
    </>
  );
}

function CurrentToolOptions() {
  const editor = useEditor();
  const { settings } = editor;
  const tool = editor.tool;
  if (isSelectionTool(tool)) {
    return (
      <>
        {tool === "magicWand" && (
          <Check
            label="Contiguous"
            checked={settings.wandContiguous}
            onChange={(wandContiguous) =>
              editor.updateSettings({ wandContiguous })
            }
          />
        )}
        <span className="hint">
          Shift adds, Alt subtracts. Drag inside the selection to move it.
        </span>
      </>
    );
  }
  switch (tool) {
    case "fill":
      return (
        <Check
          label="Contiguous"
          checked={settings.fillContiguous}
          onChange={(fillContiguous) =>
            editor.updateSettings({ fillContiguous })
          }
        />
      );
    case "line":
      return <span className="hint">Shift snaps to 45°.</span>;
    case "rectangle":
    case "ellipse":
      return (
        <>
          <Check
            label="Filled"
            checked={settings.shapeFilled}
            onChange={(shapeFilled) => editor.updateSettings({ shapeFilled })}
          />
          <span className="hint">Shift keeps it square.</span>
        </>
      );
    case "text":
      return <TextOptions />;
    case "pencil":
    case "eraser":
      return (
        <span className="hint">
          Shift+click draws a line from the last point. Alt picks a color.
        </span>
      );
    default:
      return null;
  }
}

function TextOptions() {
  const editor = useEditor();
  const { text, textStyle } = editor.settings;
  return (
    <>
      <input
        className="option-input text-value"
        aria-label="Text"
        value={text}
        onChange={(event) =>
          editor.updateSettings({ text: event.target.value })
        }
      />
      <input
        className="option-input font-name"
        aria-label="Font"
        list="text-fonts"
        value={textStyle.font}
        onChange={(event) =>
          editor.updateSettings({
            textStyle: { ...textStyle, font: event.target.value },
          })
        }
      />
      <datalist id="text-fonts">
        {TEXT_FONTS.map((font) => (
          <option key={font} value={font} />
        ))}
      </datalist>
      <label className="option-field">
        Size
        <input
          className="option-input number"
          type="number"
          min={MIN_TEXT_SIZE}
          max={MAX_TEXT_SIZE}
          value={textStyle.size}
          onChange={(event) => {
            const size = Number(event.target.value);
            if (Number.isFinite(size) && size > 0) {
              editor.updateSettings({ textStyle: { ...textStyle, size } });
            }
          }}
        />
      </label>
      <span className="hint">Click the canvas to place it.</span>
    </>
  );
}

function Check({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    // 체크박스가 초점을 가져가면 Space가 체크박스를 누르게 되므로 초점을 주지 않는다.
    <label
      className="option-field"
      onMouseDown={(event) => event.preventDefault()}
    >
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
      {label}
    </label>
  );
}
