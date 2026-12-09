import { Fragment, type ComponentType } from "react";
import {
  IconBucketDroplet,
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
import { TOOL_GROUPS, toolLabel, type ToolId } from "../editor/tools";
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

/** 왼쪽 도구 아이콘 줄. */
export function ToolStrip() {
  const editor = useEditor();
  return (
    <nav className="tool-strip" aria-label={t("menu.tools")}>
      {TOOL_GROUPS.map((group, i) => (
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
    </nav>
  );
}
