import {
  IconCheck,
  IconCircleFilled,
  IconSquareFilled,
  IconGridDots,
  IconMinus,
  IconPlus,
  IconStack2,
  IconX,
  IconZoomScan,
} from "@tabler/icons-react";
import {
  INK_MODES,
  type InkMode,
  MAX_BRUSH_SIZE,
  MAX_OPACITY,
  MAX_TOLERANCE,
  MIN_BRUSH_SIZE,
  ROTATION_ALGORITHMS,
  type RotationAlgorithm,
} from "../core";
import {
  type EyedropperSettings,
  type RegionSettings,
} from "../editor/settings";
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
      <AngleOption />
      <span className="hint">
        Drag to move, handles to resize, outside a corner to rotate.
      </span>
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
        {tool === "magicWand" && <RegionOptions target="wand" />}
        {editor.hasSelection && <AngleOption />}
        <span className="hint">
          Shift adds, Alt subtracts. Drag inside the selection to move it.
        </span>
      </>
    );
  }
  switch (tool) {
    case "move":
      return (
        <>
          {editor.hasSelection && <AngleOption />}
          <span className="hint">
            Moves the selection, or the whole layer without one. Hold Ctrl in
            other tools.
          </span>
        </>
      );
    case "fill":
      return (
        <>
          <InkOptions />
          <RegionOptions target="fill" />
        </>
      );
    case "eyedropper":
      return <EyedropperOptions />;
    case "line":
      return (
        <>
          <BrushOptions />
          <InkOptions />
          <span className="hint">Shift snaps to 45°.</span>
        </>
      );
    case "rectangle":
    case "ellipse":
      return (
        <>
          <BrushOptions />
          <InkOptions />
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
        <>
          <BrushOptions />
          {tool === "pencil" && <InkOptions />}
          <Check
            label="Pixel-perfect"
            title="Removes L-shaped corners from freehand lines (1px brush only)"
            checked={settings.pixelPerfect}
            disabled={editor.brushFor(tool).size > 1}
            onChange={(pixelPerfect) => editor.updateSettings({ pixelPerfect })}
          />
          <span className="hint">
            Shift+click draws a line from the last point. Alt picks a color.
          </span>
        </>
      );
    default:
      return null;
  }
}

/** 선택한 픽셀의 회전 각도. 바꾸면 선택을 떼어 내 돌린다. */
function AngleOption() {
  const editor = useEditor();
  const angle = editor.floatingAngle;
  const commit = (input: HTMLInputElement) => {
    const value = Number(input.value);
    if (input.value.trim() !== "" && value !== angle) editor.setAngle(value);
    input.value = String(editor.floatingAngle);
  };
  return (
    <>
      <label
        className="option-field"
        title="Rotation in degrees, clockwise. Drag outside a corner handle to rotate; Shift snaps to 15°."
      >
        Angle
        <input
          // 핸들로 돌리면 입력란도 새 값으로 다시 그린다.
          key={angle}
          className="option-input number"
          type="number"
          min={-180}
          max={180}
          defaultValue={angle}
          onBlur={(event) => commit(event.currentTarget)}
          onKeyDown={(event) => {
            if (event.key === "Enter") event.currentTarget.blur();
          }}
        />
      </label>
      <label
        className="option-field"
        title={ROTATION_TITLES[editor.settings.rotation]}
      >
        Rotation
        <select
          className="option-input"
          value={editor.settings.rotation}
          onChange={(event) => {
            editor.updateSettings({
              rotation: event.target.value as RotationAlgorithm,
            });
            // 선택 상자가 초점을 갖고 있으면 단축키가 먹지 않는다.
            event.target.blur();
          }}
        >
          {ROTATION_ALGORITHMS.map((algorithm) => (
            <option
              key={algorithm}
              value={algorithm}
              title={ROTATION_TITLES[algorithm]}
            >
              {ROTATION_LABELS[algorithm]}
            </option>
          ))}
        </select>
      </label>
      <div className="separator" />
    </>
  );
}

const ROTATION_LABELS: Record<RotationAlgorithm, string> = {
  fast: "Fast",
  rotsprite: "RotSprite",
};

const ROTATION_TITLES: Record<RotationAlgorithm, string> = {
  fast: "Nearest pixel. Quick, but lines can break near 45°",
  rotsprite:
    "Smooths edges at 8x before rotating. Cleaner lines, no new colors",
};

/** 붓 크기와 모양. 지우개는 자기 붓을, 나머지 붓 도구는 같은 붓을 바꾼다. */
function BrushOptions() {
  const editor = useEditor();
  const tool = editor.tool;
  const brush = editor.brushFor(tool);
  const commit = (input: HTMLInputElement) => {
    const size = Number(input.value);
    if (Number.isFinite(size)) editor.setBrush(tool, { size });
    input.value = String(editor.brushFor(tool).size);
  };
  return (
    <>
      <label
        className="option-field"
        title={`Brush size (${commandTitle(editor, "brush.smaller")} / ${commandTitle(editor, "brush.bigger")})`}
      >
        Size
        <input
          // 단축키로 크기가 바뀌면 입력란도 새 값으로 다시 그린다.
          key={`${tool === "eraser" ? "eraser" : "brush"}:${brush.size}`}
          className="option-input number"
          type="number"
          min={MIN_BRUSH_SIZE}
          max={MAX_BRUSH_SIZE}
          defaultValue={brush.size}
          onBlur={(event) => commit(event.currentTarget)}
          onKeyDown={(event) => {
            if (event.key === "Enter") event.currentTarget.blur();
          }}
        />
      </label>
      <BarButton
        title="Round brush"
        active={brush.shape === "circle"}
        onClick={() => editor.setBrush(tool, { shape: "circle" })}
      >
        <IconCircleFilled size={13} />
      </BarButton>
      <BarButton
        title="Square brush"
        active={brush.shape === "square"}
        onClick={() => editor.setBrush(tool, { shape: "square" })}
      >
        <IconSquareFilled size={13} />
      </BarButton>
      <div className="separator" />
    </>
  );
}

const INK_LABELS: Record<InkMode, string> = {
  simple: "Simple",
  blend: "Blend",
  lockAlpha: "Lock alpha",
};

const INK_TITLES: Record<InkMode, string> = {
  simple: "Replace pixels with the color",
  blend: "Composite the color over existing pixels",
  lockAlpha:
    "Change color only where pixels are not transparent, keeping alpha",
};

/** 잉크 방식과 불투명도. 연필·직선·도형·채우기가 함께 쓴다. */
function InkOptions() {
  const editor = useEditor();
  const ink = editor.settings.ink;
  const commitOpacity = (input: HTMLInputElement) => {
    const value = Number(input.value);
    if (Number.isFinite(value)) {
      const opacity = Math.min(MAX_OPACITY, Math.max(0, Math.round(value)));
      editor.updateSettings({ ink: { ...ink, opacity } });
    }
    input.value = String(editor.settings.ink.opacity);
  };
  return (
    <>
      <label className="option-field" title={INK_TITLES[ink.mode]}>
        Ink
        <select
          className="option-input"
          value={ink.mode}
          onChange={(event) => {
            editor.updateSettings({
              ink: { ...ink, mode: event.target.value as InkMode },
            });
            // 선택 상자가 초점을 갖고 있으면 단축키가 먹지 않는다.
            event.target.blur();
          }}
        >
          {INK_MODES.map((mode) => (
            <option key={mode} value={mode} title={INK_TITLES[mode]}>
              {INK_LABELS[mode]}
            </option>
          ))}
        </select>
      </label>
      <label className="option-field" title="Opacity of the color, 0 to 255">
        Opacity
        <input
          key={`opacity:${ink.opacity}`}
          className="option-input number"
          type="number"
          min={0}
          max={MAX_OPACITY}
          defaultValue={ink.opacity}
          onBlur={(event) => commitOpacity(event.currentTarget)}
          onKeyDown={(event) => {
            if (event.key === "Enter") event.currentTarget.blur();
          }}
        />
      </label>
      <div className="separator" />
    </>
  );
}

function EyedropperOptions() {
  const editor = useEditor();
  const options = editor.settings.eyedropper;
  const update = (change: Partial<EyedropperSettings>) =>
    editor.updateSettings({ eyedropper: { ...options, ...change } });
  return (
    <>
      <Check
        label="All layers"
        title="Pick the color you see instead of the current layer's pixel"
        checked={options.sample === "merged"}
        onChange={(merged) => update({ sample: merged ? "merged" : "layer" })}
      />
      <Check
        label="Pick transparent"
        title="Transparent pixels set the color to transparent instead of being skipped"
        checked={options.pickTransparent}
        onChange={(pickTransparent) => update({ pickTransparent })}
      />
    </>
  );
}

/** 채우기·자동 선택이 같은 색 영역을 고르는 방법. */
function RegionOptions({ target }: { target: "fill" | "wand" }) {
  const editor = useEditor();
  const options = editor.settings[target];
  const update = (change: Partial<RegionSettings>) =>
    editor.updateSettings({ [target]: { ...options, ...change } });
  const commitTolerance = (input: HTMLInputElement) => {
    const value = Number(input.value);
    if (Number.isFinite(value)) {
      update({
        tolerance: Math.min(MAX_TOLERANCE, Math.max(0, Math.round(value))),
      });
    }
    input.value = String(editor.settings[target].tolerance);
  };
  return (
    <>
      <label
        className="option-field"
        title="How far each channel (R, G, B, A) may differ, 0 to 255"
      >
        Tolerance
        <input
          key={`${target}:${options.tolerance}`}
          className="option-input number"
          type="number"
          min={0}
          max={MAX_TOLERANCE}
          defaultValue={options.tolerance}
          onBlur={(event) => commitTolerance(event.currentTarget)}
          onKeyDown={(event) => {
            if (event.key === "Enter") event.currentTarget.blur();
          }}
        />
      </label>
      <Check
        label="Contiguous"
        checked={options.contiguous}
        onChange={(contiguous) => update({ contiguous })}
      />
      <Check
        label="Diagonal"
        title="Pixels touching only at corners count as connected"
        checked={options.diagonal}
        disabled={!options.contiguous}
        onChange={(diagonal) => update({ diagonal })}
      />
      <Check
        label="All layers"
        title="Read colors from all visible layers instead of the current one"
        checked={options.sample === "merged"}
        onChange={(merged) => update({ sample: merged ? "merged" : "layer" })}
      />
    </>
  );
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
  title,
  checked,
  disabled = false,
  onChange,
}: {
  label: string;
  title?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    // 체크박스가 초점을 가져가면 Space가 체크박스를 누르게 되므로 초점을 주지 않는다.
    <label
      className={`option-field ${disabled ? "disabled" : ""}`}
      title={title}
      onMouseDown={(event) => event.preventDefault()}
    >
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
      />
      {label}
    </label>
  );
}
