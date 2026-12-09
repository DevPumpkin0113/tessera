import { type CommandId, COMMANDS, ZOOM_PRESETS } from "../editor/commands";
import { type Editor } from "../editor/editor";
import { TOOL_GROUPS } from "../editor/tools";

export interface MenuItem {
  id: CommandId;
  label: string;
  shortcut?: string;
  /** 켜고 끄는 항목이면 지금 상태. */
  checked?: boolean;
  /** 지금 눌러도 아무 일이 없는 항목. 흐리게 보인다. */
  dimmed: boolean;
}

export type MenuEntry = MenuItem | "separator";

export interface Menu {
  label: string;
  entries: MenuEntry[];
}

type MenuLayout = { label: string; items: (CommandId | "-")[] }[];

/** 메뉴 구성. 이름과 단축키는 명령 목록과 키맵에서 가져온다. */
const MENU_LAYOUT: MenuLayout = [
  {
    label: "File",
    items: [
      "file.new",
      "file.open",
      "file.save",
      "file.saveAs",
      "file.exportPng",
      "-",
      "file.exit",
    ],
  },
  {
    label: "Edit",
    items: [
      "edit.undo",
      "edit.redo",
      "-",
      "edit.cut",
      "edit.copy",
      "edit.paste",
      "edit.delete",
      "-",
      "edit.selectAll",
      "edit.deselect",
      "edit.apply",
      "-",
      "color.swap",
      "color.addToPalette",
    ],
  },
  {
    label: "View",
    items: [
      "view.grid",
      "view.onionSkin",
      "-",
      "view.zoomIn",
      "view.zoomOut",
      "view.fit",
      ...ZOOM_PRESETS.map((zoom) => `view.zoom${zoom}` as const),
      "-",
      "view.stress",
    ],
  },
  {
    label: "Tools",
    items: TOOL_GROUPS.flatMap((group, i) => [
      ...(i > 0 ? (["-"] as const) : []),
      ...group.map((tool) => `tool.${tool}` as const),
    ]),
  },
  {
    label: "Layer",
    items: [
      "layer.new",
      "layer.duplicate",
      "layer.delete",
      "-",
      "layer.moveUp",
      "layer.moveDown",
      "layer.toggleVisible",
      "-",
      "layer.next",
      "layer.previous",
    ],
  },
  {
    label: "Frame",
    items: [
      "frame.new",
      "frame.duplicate",
      "frame.delete",
      "-",
      "frame.previous",
      "frame.next",
      "frame.play",
    ],
  },
];

export function buildMenus(editor: Editor): Menu[] {
  return MENU_LAYOUT.map(({ label, items }) => ({
    label,
    entries: items.map((item): MenuEntry => {
      if (item === "-") {
        return "separator";
      }
      const state = editor.commandState(item);
      return {
        id: item,
        label: COMMANDS[item].label,
        shortcut: editor.keymap.label(item),
        checked: state.checked,
        dimmed: !state.enabled,
      };
    }),
  }));
}

/** 버튼 툴팁. 단축키가 있으면 괄호로 붙인다. */
export function commandTitle(editor: Editor, id: CommandId): string {
  const shortcut = editor.keymap.label(id);
  return shortcut ? `${COMMANDS[id].label} (${shortcut})` : COMMANDS[id].label;
}
