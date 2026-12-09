import { Fragment, type ComponentType } from "react";
import {
  IconBucketDroplet,
  IconChevronLeft,
  IconChevronRight,
  IconCircle,
  IconColorPicker,
  IconEraser,
  IconHandStop,
  IconLasso,
  IconLine,
  IconArrowsMove,
  IconMarquee2,
  IconPencil,
  IconSquare,
  IconTypography,
  IconWand,
  type IconProps,
} from "@tabler/icons-react";
import {
  PRIMARY_TOOLS,
  TOOL_GROUPS,
  toolLabel,
  type ToolId,
} from "../editor/tools";
import { commandTitle } from "./menus";
import { t } from "../i18n";
import { useEditor } from "./useEditor";

const TOOL_ICONS: Record<ToolId, ComponentType<IconProps>> = {
  move: IconArrowsMove,
  select: IconMarquee2,
  lasso: IconLasso,
  magicWand: IconWand,
  pencil: IconPencil,
  eraser: IconEraser,
  fill: IconBucketDroplet,
  eyedropper: IconColorPicker,
  line: IconLine,
  rectangle: IconSquare,
  ellipse: IconCircle,
  text: IconTypography,
  hand: IconHandStop,
};

/**
 * 캔버스 아래쪽 가운데에 떠 있는 도구 막대. 접으면 주요 도구(`PRIMARY_TOOLS`)와 지금 도구만,
 * 펼치면 모든 도구를 묶음별로 보인다. 그리는 동안은 흐려져 아래 그림이 보인다.
 */
export function ToolStrip() {
  const editor = useEditor();
  const expanded = editor.toolsExpanded;
  const groups = expanded
    ? TOOL_GROUPS
    : [
        TOOL_GROUPS.flat().filter(
          (tool) => PRIMARY_TOOLS.includes(tool) || tool === editor.tool,
        ),
      ];
  const ToggleIcon = expanded ? IconChevronLeft : IconChevronRight;
  const toggleLabel = t(expanded ? "tools.collapse" : "tools.expand");
  return (
    <nav
      className={`tool-strip ${editor.dragging ? "dimmed" : ""}`}
      aria-label={t("menu.tools")}
    >
      {groups.map((group, i) => (
        <Fragment key={group[0]}>
          {i > 0 && <div className="tool-separator" />}
          {group.map((tool) => {
            const Icon = TOOL_ICONS[tool];
            return (
              <button
                key={tool}
                type="button"
                className={`tool-button ${editor.tool === tool ? "active" : ""}`}
                title={commandTitle(editor, `tool.${tool}`)}
                aria-label={toolLabel(tool)}
                aria-pressed={editor.tool === tool}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => editor.setTool(tool)}
              >
                <Icon size={18} stroke={1.75} />
              </button>
            );
          })}
        </Fragment>
      ))}
      <div className="tool-separator" />
      <button
        type="button"
        className="tool-button"
        title={toggleLabel}
        aria-label={toggleLabel}
        aria-expanded={expanded}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => editor.toggleToolsExpanded()}
      >
        <ToggleIcon size={16} stroke={1.75} />
      </button>
    </nav>
  );
}
