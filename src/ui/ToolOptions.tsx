import {
  IconCheck,
  IconChevronDown,
  IconCircleFilled,
  IconGhost2,
  IconLayoutSidebar,
  IconSquareFilled,
  IconGrid4x4,
  IconGridDots,
  IconMinus,
  IconPictureInPicture,
  IconPlus,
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
import { isSelectionTool, toolLabel } from "../editor/tools";
import { commandLabel } from "../editor/commands";
import { t } from "../i18n";
import { BarButton } from "./BarButton";
import { Checkbox } from "./controls/Checkbox";
import { Dropdown } from "./controls/Dropdown";
import { NumberField } from "./controls/NumberField";
import { commandTitle, gridContextMenu, zoomMenu } from "./menus";
import { useContextMenu } from "./useContextMenu";
import { useEditor } from "./useEditor";
import { Combobox } from "./controls/Combobox";
import { TextField } from "./controls/TextField";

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
  const openContextMenu = useContextMenu();
  return (
    <div className="tool-options">
      <BarButton
        title={commandTitle(editor, "view.filePanel")}
        active={editor.filePanelVisible}
        onClick={() => editor.toggleFilePanel()}
      >
        <IconLayoutSidebar size={16} />
      </BarButton>
      <div className="separator" />
      <span className="tool-name">{toolLabel(editor.tool)}</span>
      <div className="separator" />
      {editor.hasFloating ? <FloatingOptions /> : <CurrentToolOptions />}
      <div className="spacer" />
      <BarButton
        title={commandTitle(editor, "view.onionSkin")}
        active={editor.onionSkin}
        onClick={() => editor.toggleOnionSkin()}
      >
        <IconGhost2 size={16} />
      </BarButton>
      <BarButton
        title={commandTitle(editor, "view.grid")}
        active={editor.showGrid}
        onClick={() => editor.toggleGrid()}
      >
        <IconGridDots size={16} />
      </BarButton>
      {/* 우클릭하면 격자 설정을 열 수 있다. */}
      <span onContextMenu={(event) => openContextMenu(event, gridContextMenu)}>
        <BarButton
          title={commandTitle(editor, "view.tileGrid")}
          active={editor.showTileGrid}
          onClick={() => editor.toggleTileGrid()}
        >
          <IconGrid4x4 size={16} />
        </BarButton>
      </span>
      <BarButton
        title={commandLabel("view.gridSettings")}
        narrow
        onClick={(event) => openContextMenu(event, gridContextMenu)}
      >
        <IconChevronDown size={12} />
      </BarButton>
      <div className="separator" />
      <BarButton
        title={commandTitle(editor, "view.zoomOut")}
        onClick={() => editor.zoomAtCenter(-1)}
      >
        <IconMinus size={16} />
      </BarButton>
      <button
        type="button"
        className="zoom-label"
        title={t("option.zoomLevels")}
        onMouseDown={(event) => event.preventDefault()}
        onClick={(event) => openContextMenu(event, zoomMenu)}
      >
        {editor.viewport.zoom * 100}%
      </button>
      <BarButton
        title={commandTitle(editor, "view.zoomIn")}
        onClick={() => editor.zoomAtCenter(1)}
      >
        <IconPlus size={16} />
      </BarButton>
      <BarButton
        title={commandTitle(editor, "view.fit")}
        onClick={() => editor.fitToArea()}
      >
        <IconZoomScan size={16} />
      </BarButton>
      <div className="separator" />
      <BarButton
        title={commandTitle(editor, "view.preview")}
        active={editor.previewOpen}
        onClick={() => editor.togglePreview()}
      >
        <IconPictureInPicture size={16} />
      </BarButton>
    </div>
  );
}

function FloatingOptions() {
  const editor = useEditor();
  return (
    <>
      <AngleOption />
      <button
        type="button"
        className="text-button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => editor.run("edit.apply")}
      >
        <IconCheck size={14} /> {t("option.apply")}
      </button>
      <button
        type="button"
        className="text-button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => editor.run("edit.cancel")}
      >
        <IconX size={14} /> {t("option.cancel")}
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
      </>
    );
  }
  switch (tool) {
    case "move":
      return editor.hasSelection ? <AngleOption /> : null;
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
        </>
      );
    case "rectangle":
    case "ellipse":
      return (
        <>
          <BrushOptions />
          <InkOptions />
          <Checkbox
            label={t("option.filled")}
            checked={settings.shapeFilled}
            onChange={(shapeFilled) => editor.updateSettings({ shapeFilled })}
          />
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
          <Checkbox
            label={t("option.pixelPerfect")}
            title={t("option.pixelPerfectNote")}
            checked={settings.pixelPerfect}
            disabled={editor.brushFor(tool).size > 1}
            onChange={(pixelPerfect) => editor.updateSettings({ pixelPerfect })}
          />
          {editor.brushFor(tool).size > 1 && (
            <span className="option-hint" title={t("option.pixelPerfectNote")}>
              1px
            </span>
          )}
        </>
      );
    default:
      return null;
  }
}

/** 선택한 픽셀의 회전 각도. 바꾸면 선택을 떼어 내 돌린다. */
function AngleOption() {
  const editor = useEditor();
  return (
    <>
      <label className="option-field">
        {t("option.angle")}
        {/* 범위는 편집기가 -180~180으로 맞춘다. */}
        <NumberField
          value={editor.floatingAngle}
          onCommit={(angle) => editor.setAngle(angle)}
        />
      </label>
      <div className="option-field">
        {t("option.rotation")}
        <Dropdown<RotationAlgorithm>
          label={t("option.rotation")}
          value={editor.settings.rotation}
          options={ROTATION_ALGORITHMS.map((algorithm) => ({
            value: algorithm,
            label: t(`rotation.${algorithm}`),
          }))}
          onChange={(rotation) => editor.updateSettings({ rotation })}
        />
      </div>
      <div className="separator" />
    </>
  );
}

/** 붓 크기와 모양. 지우개는 자기 붓을, 나머지 붓 도구는 같은 붓을 바꾼다. */
function BrushOptions() {
  const editor = useEditor();
  const tool = editor.tool;
  const brush = editor.brushFor(tool);
  return (
    <>
      <label className="option-field">
        {t("option.size")}
        <NumberField
          value={brush.size}
          min={MIN_BRUSH_SIZE}
          max={MAX_BRUSH_SIZE}
          onCommit={(size) => editor.setBrush(tool, { size })}
        />
      </label>
      <BarButton
        title={t("option.roundBrush")}
        active={brush.shape === "circle"}
        onClick={() => editor.setBrush(tool, { shape: "circle" })}
      >
        <IconCircleFilled size={13} />
      </BarButton>
      <BarButton
        title={t("option.squareBrush")}
        active={brush.shape === "square"}
        onClick={() => editor.setBrush(tool, { shape: "square" })}
      >
        <IconSquareFilled size={13} />
      </BarButton>
      <div className="separator" />
    </>
  );
}

/** 잉크 방식과 불투명도. 연필·직선·도형·채우기가 함께 쓴다. */
function InkOptions() {
  const editor = useEditor();
  const ink = editor.settings.ink;
  return (
    <>
      <div className="option-field">
        {t("option.ink")}
        <Dropdown<InkMode>
          label={t("option.ink")}
          value={ink.mode}
          options={INK_MODES.map((mode) => ({
            value: mode,
            label: t(`ink.${mode}`),
          }))}
          onChange={(mode) => editor.updateSettings({ ink: { ...ink, mode } })}
        />
      </div>
      <label className="option-field">
        {t("option.opacity")}
        <NumberField
          value={ink.opacity}
          min={0}
          max={MAX_OPACITY}
          onCommit={(opacity) =>
            editor.updateSettings({ ink: { ...ink, opacity } })
          }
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
      <Checkbox
        label={t("option.allLayers")}
        checked={options.sample === "merged"}
        onChange={(merged) => update({ sample: merged ? "merged" : "layer" })}
      />
      <Checkbox
        label={t("option.pickTransparent")}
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
  return (
    <>
      <label className="option-field">
        {t("option.tolerance")}
        <NumberField
          value={options.tolerance}
          min={0}
          max={MAX_TOLERANCE}
          onCommit={(tolerance) => update({ tolerance })}
        />
      </label>
      <Checkbox
        label={t("option.contiguous")}
        checked={options.contiguous}
        onChange={(contiguous) => update({ contiguous })}
      />
      <Checkbox
        label={t("option.diagonal")}
        checked={options.diagonal}
        disabled={!options.contiguous}
        onChange={(diagonal) => update({ diagonal })}
      />
      <Checkbox
        label={t("option.allLayers")}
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
      <TextField
        className="text-value"
        aria-label={t("option.text")}
        value={text}
        onChange={(event) =>
          editor.updateSettings({ text: event.target.value })
        }
      />
      <Combobox
        className="font-name"
        label={t("option.font")}
        value={textStyle.font}
        options={TEXT_FONTS}
        onChange={(font) =>
          editor.updateSettings({ textStyle: { ...textStyle, font } })
        }
      />
      <label className="option-field">
        {t("option.size")}
        <NumberField
          value={textStyle.size}
          min={MIN_TEXT_SIZE}
          max={MAX_TEXT_SIZE}
          onCommit={(size) =>
            editor.updateSettings({ textStyle: { ...textStyle, size } })
          }
        />
      </label>
    </>
  );
}
