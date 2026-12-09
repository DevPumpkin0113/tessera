/**
 * 편집기 명령 목록. 메뉴, 단축키, 버튼이 모두 이 ID로 명령을 부른다.
 * 키 연결은 `keymap.ts`에만 둔다.
 */

import {
  RIGHT_CLICK_LABELS,
  RIGHT_CLICK_MODES,
  type RightClickMode,
} from "./settings";
import { TOOL_IDS, TOOL_LABELS, type ToolId } from "./tools";

/** 숫자 키 자리로 고르는 확대 단계(캔버스 픽셀당 장치 픽셀). */
export const ZOOM_PRESETS = [1, 2, 4, 8, 16, 32] as const;

interface CommandInfo {
  readonly label: string;
  /** 키를 누르고 있을 때 반복해도 되는 명령. 파일 명령처럼 한 번만 해야 하는 것은 `false`. */
  readonly repeat?: boolean;
}

const BASE_COMMANDS = {
  "file.new": { label: "New…" },
  "file.open": { label: "Open…" },
  "file.save": { label: "Save" },
  "file.saveAs": { label: "Save as…" },
  "file.exportPng": { label: "Export PNG…" },
  "file.exit": { label: "Exit" },

  "edit.undo": { label: "Undo", repeat: true },
  "edit.redo": { label: "Redo", repeat: true },
  "edit.cut": { label: "Cut" },
  "edit.copy": { label: "Copy" },
  "edit.paste": { label: "Paste" },
  "edit.delete": { label: "Delete" },
  "edit.selectAll": { label: "Select all" },
  "edit.deselect": { label: "Deselect" },
  "edit.apply": { label: "Apply floating pixels" },
  "edit.cancel": { label: "Cancel" },
  "edit.flipHorizontal": { label: "Flip horizontal" },
  "edit.flipVertical": { label: "Flip vertical" },
  "edit.rotateClockwise": { label: "Rotate 90° clockwise" },
  "edit.rotate180": { label: "Rotate 180°" },
  "edit.rotateCounterclockwise": { label: "Rotate 90° counterclockwise" },
  "edit.nudgeLeft": { label: "Nudge left", repeat: true },
  "edit.nudgeRight": { label: "Nudge right", repeat: true },
  "edit.nudgeUp": { label: "Nudge up", repeat: true },
  "edit.nudgeDown": { label: "Nudge down", repeat: true },
  "edit.nudgeLeftFar": { label: "Nudge left 8px", repeat: true },
  "edit.nudgeRightFar": { label: "Nudge right 8px", repeat: true },
  "edit.nudgeUpFar": { label: "Nudge up 8px", repeat: true },
  "edit.nudgeDownFar": { label: "Nudge down 8px", repeat: true },

  "view.grid": { label: "Pixel grid" },
  "view.onionSkin": { label: "Onion skin" },
  "view.zoomIn": { label: "Zoom in", repeat: true },
  "view.zoomOut": { label: "Zoom out", repeat: true },
  "view.fit": { label: "Fit to window" },
  "view.stress": { label: "Stress test" },

  "color.swap": { label: "Swap colors" },

  "brush.bigger": { label: "Bigger brush", repeat: true },
  "brush.smaller": { label: "Smaller brush", repeat: true },
  "color.addToPalette": { label: "Add color to palette" },

  "layer.new": { label: "New layer" },
  "layer.duplicate": { label: "Duplicate layer" },
  "layer.delete": { label: "Delete layer" },
  "layer.moveUp": { label: "Move layer up" },
  "layer.moveDown": { label: "Move layer down" },
  "layer.toggleVisible": { label: "Show or hide layer" },
  "layer.previous": { label: "Layer below", repeat: true },
  "layer.next": { label: "Layer above", repeat: true },

  "frame.new": { label: "New frame" },
  "frame.duplicate": { label: "Duplicate frame" },
  "frame.delete": { label: "Delete frame" },
  "frame.previous": { label: "Previous frame", repeat: true },
  "frame.next": { label: "Next frame", repeat: true },
  "frame.play": { label: "Play or stop" },
} satisfies Record<string, CommandInfo>;

type ToolCommandId = `tool.${ToolId}`;
type ZoomCommandId = `view.zoom${(typeof ZOOM_PRESETS)[number]}`;
type RightClickCommandId = `rightClick.${RightClickMode}`;

export type CommandId =
  | keyof typeof BASE_COMMANDS
  | ToolCommandId
  | ZoomCommandId
  | RightClickCommandId;

export const COMMANDS: Record<CommandId, CommandInfo> = {
  ...BASE_COMMANDS,
  ...(Object.fromEntries(
    TOOL_IDS.map((tool) => [`tool.${tool}`, { label: TOOL_LABELS[tool] }]),
  ) as Record<ToolCommandId, CommandInfo>),
  ...(Object.fromEntries(
    ZOOM_PRESETS.map((zoom) => [
      `view.zoom${zoom}`,
      { label: `Zoom ${zoom * 100}%` },
    ]),
  ) as Record<ZoomCommandId, CommandInfo>),
  ...(Object.fromEntries(
    RIGHT_CLICK_MODES.map((mode) => [
      `rightClick.${mode}`,
      { label: `Right-click: ${RIGHT_CLICK_LABELS[mode]}` },
    ]),
  ) as Record<RightClickCommandId, CommandInfo>),
};

export function isCommandId(value: string): value is CommandId {
  return Object.hasOwn(COMMANDS, value);
}

export function toolCommand(tool: ToolId): CommandId {
  return `tool.${tool}`;
}
