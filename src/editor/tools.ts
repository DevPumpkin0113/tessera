/** 도구 목록. 도구 줄의 순서와 이름은 여기서 정한다. 아이콘은 화면 쪽(`ToolStrip`)이 붙인다. */

export const TOOL_IDS = [
  "move",
  "select",
  "lasso",
  "magicWand",
  "pencil",
  "eraser",
  "fill",
  "eyedropper",
  "line",
  "rectangle",
  "ellipse",
  "text",
  "hand",
] as const;

export type ToolId = (typeof TOOL_IDS)[number];

export const TOOL_LABELS: Record<ToolId, string> = {
  move: "Move",
  select: "Rectangle select",
  lasso: "Lasso select",
  magicWand: "Magic wand",
  pencil: "Pencil",
  eraser: "Eraser",
  fill: "Fill",
  eyedropper: "Eyedropper",
  line: "Line",
  rectangle: "Rectangle",
  ellipse: "Ellipse",
  text: "Text",
  hand: "Hand",
};

/** 도구 줄에서 구분선으로 나누는 묶음. */
export const TOOL_GROUPS: readonly (readonly ToolId[])[] = [
  ["move", "select", "lasso", "magicWand"],
  ["pencil", "eraser", "fill", "eyedropper"],
  ["line", "rectangle", "ellipse", "text"],
  ["hand"],
];

export type SelectionToolId = "select" | "lasso" | "magicWand";
export type ShapeToolId = "line" | "rectangle" | "ellipse";

export function isSelectionTool(tool: ToolId): tool is SelectionToolId {
  return tool === "select" || tool === "lasso" || tool === "magicWand";
}

export function isShapeTool(tool: ToolId): tool is ShapeToolId {
  return tool === "line" || tool === "rectangle" || tool === "ellipse";
}

/** 떠 있는 픽셀을 내려놓지 않고 옮기기·크기 조절 핸들을 보여 주는 도구. */
export function isTransformTool(tool: ToolId): boolean {
  return tool === "move" || isSelectionTool(tool);
}

/** 붓 크기·모양을 쓰는 도구. */
export function isBrushTool(tool: ToolId): boolean {
  return tool === "pencil" || tool === "eraser" || isShapeTool(tool);
}
