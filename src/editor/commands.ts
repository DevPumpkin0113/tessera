/**
 * 편집기 명령 목록. 메뉴, 단축키, 버튼이 모두 이 ID로 명령을 부른다.
 * 키 연결은 `keymap.ts`에만 둔다.
 */

import {
  type Language,
  LANGUAGES,
  LOCALE_NAMES,
  type MessageKey,
  t,
} from "../i18n";
import { RIGHT_CLICK_MODES, type RightClickMode } from "./settings";
import { TOOL_IDS, toolLabel, type ToolId } from "./tools";

/** 숫자 키 자리로 고르는 확대 단계(캔버스 픽셀당 장치 픽셀). */
export const ZOOM_PRESETS = [0.5, 1, 2, 4, 8, 16, 32] as const;

/** 명령 이름은 문구 사전의 `command.<ID>`에 둔다(`commandLabel`). */
interface CommandInfo {
  /** 키를 누르고 있을 때 반복해도 되는 명령. 파일 명령처럼 한 번만 해야 하는 것은 `false`. */
  readonly repeat?: boolean;
}

const BASE_COMMANDS = {
  "file.new": {},
  "file.open": {},
  "file.openFolder": {},
  "file.save": {},
  "file.saveAs": {},
  "file.exportPng": {},
  "file.close": {},
  "file.nextTab": {},
  "file.previousTab": {},
  "file.settings": {},
  "file.exit": {},

  "edit.undo": { repeat: true },
  "edit.redo": { repeat: true },
  "edit.cut": {},
  "edit.copy": {},
  "edit.paste": {},
  "edit.pasteAsNewSprite": {},
  "edit.delete": {},
  "edit.selectAll": {},
  "edit.deselect": {},
  "edit.apply": {},
  "edit.cancel": {},
  "edit.flipHorizontal": {},
  "edit.flipVertical": {},
  "edit.rotateClockwise": {},
  "edit.rotate180": {},
  "edit.rotateCounterclockwise": {},
  "edit.nudgeLeft": { repeat: true },
  "edit.nudgeRight": { repeat: true },
  "edit.nudgeUp": { repeat: true },
  "edit.nudgeDown": { repeat: true },
  "edit.nudgeLeftFar": { repeat: true },
  "edit.nudgeRightFar": { repeat: true },
  "edit.nudgeUpFar": { repeat: true },
  "edit.nudgeDownFar": { repeat: true },

  "view.grid": {},
  "view.tileGrid": {},
  "view.gridSettings": {},
  "view.onionSkin": {},
  "view.filePanel": {},
  "view.preview": {},
  "view.zoomIn": { repeat: true },
  "view.zoomOut": { repeat: true },
  "view.fit": {},
  "view.stress": {},

  "color.swap": {},

  "brush.bigger": { repeat: true },
  "brush.smaller": { repeat: true },
  "color.addToPalette": {},

  "layer.new": {},
  "layer.duplicate": {},
  "layer.delete": {},
  "layer.moveUp": {},
  "layer.moveDown": {},
  "layer.toggleVisible": {},
  "layer.toggleLock": {},
  "layer.mergeDown": {},
  "layer.flatten": {},
  "layer.previous": { repeat: true },
  "layer.next": { repeat: true },

  "frame.new": {},
  "frame.duplicate": {},
  "frame.delete": {},
  "frame.previous": { repeat: true },
  "frame.next": { repeat: true },
  "frame.play": {},
} satisfies Record<string, CommandInfo>;

type ToolCommandId = `tool.${ToolId}`;
type ZoomCommandId = `view.zoom${(typeof ZOOM_PRESETS)[number]}`;
type RightClickCommandId = `rightClick.${RightClickMode}`;
type LanguageCommandId = `language.${Language}`;

export type CommandId =
  | keyof typeof BASE_COMMANDS
  | ToolCommandId
  | ZoomCommandId
  | RightClickCommandId
  | LanguageCommandId;

const generated = <T extends string>(ids: readonly T[]) =>
  Object.fromEntries(ids.map((id) => [id, {}])) as Record<T, CommandInfo>;

export const COMMANDS: Record<CommandId, CommandInfo> = {
  ...BASE_COMMANDS,
  ...generated(TOOL_IDS.map((tool) => `tool.${tool}` as const)),
  ...generated(ZOOM_PRESETS.map((zoom) => `view.zoom${zoom}` as const)),
  ...generated(RIGHT_CLICK_MODES.map((mode) => `rightClick.${mode}` as const)),
  ...generated(LANGUAGES.map((language) => `language.${language}` as const)),
};

/** 메뉴·툴팁에 보일 명령 이름(지금 언어). */
export function commandLabel(id: CommandId): string {
  const [group, name] = id.split(".") as [string, string];
  switch (group) {
    case "tool":
      return toolLabel(name as ToolId);
    case "rightClick":
      return t("command.rightClick", {
        mode: t(`rightClick.${name as RightClickMode}`),
      });
    case "language":
      return name === "system"
        ? t("command.language.system")
        : LOCALE_NAMES[name as Exclude<Language, "system">];
  }
  const zoom = ZOOM_PRESETS.find((preset) => id === `view.zoom${preset}`);
  if (zoom) return t("command.view.zoomTo", { percent: zoom * 100 });
  return t(`command.${id}` as MessageKey);
}

export function isCommandId(value: string): value is CommandId {
  return Object.hasOwn(COMMANDS, value);
}

export function toolCommand(tool: ToolId): CommandId {
  return `tool.${tool}`;
}
