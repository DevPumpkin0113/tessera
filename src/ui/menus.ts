import { type CommandId, commandLabel, ZOOM_PRESETS } from "../editor/commands";
import { type Editor } from "../editor/editor";
import { type MessageKey, t } from "../i18n";

export interface MenuItem {
  /** 목록 안에서 항목을 구별하는 값. 명령이면 명령 ID. */
  key: string;
  label: string;
  shortcut?: string;
  /** 켜고 끄는 항목이면 지금 상태. */
  checked?: boolean;
  /** 지금 눌러도 아무 일이 없는 항목. 흐리게 보인다. */
  dimmed: boolean;
  run: () => void;
}

export type MenuEntry = MenuItem | "separator";

export interface Menu {
  label: string;
  entries: MenuEntry[];
}

type MenuLayout = { label: MessageKey; items: (CommandId | "-")[] }[];

/** 메뉴 구성. 이름과 단축키는 명령 목록과 키맵에서 가져온다. */
const MENU_LAYOUT: MenuLayout = [
  {
    label: "menu.file",
    items: [
      "file.new",
      "file.open",
      "file.openFolder",
      "-",
      "file.save",
      "file.saveAs",
      "file.exportPng",
      "-",
      "file.close",
      "-",
      "file.settings",
      "-",
      "file.exit",
    ],
  },
  {
    label: "menu.edit",
    items: [
      "edit.undo",
      "edit.redo",
      "-",
      "edit.cut",
      "edit.copy",
      "edit.paste",
      "edit.pasteAsNewSprite",
      "edit.delete",
      "-",
      "edit.selectAll",
      "edit.deselect",
      "edit.apply",
      "-",
      "edit.flipHorizontal",
      "edit.flipVertical",
      "edit.rotateClockwise",
      "edit.rotateCounterclockwise",
      "edit.rotate180",
      "-",
      "color.swap",
      "color.addToPalette",
    ],
  },
  {
    label: "menu.view",
    items: [
      "view.grid",
      "view.tileGrid",
      "view.gridSettings",
      "-",
      "view.onionSkin",
      "-",
      "view.filePanel",
      "view.preview",
      "-",
      "view.zoomIn",
      "view.zoomOut",
      "view.fit",
      // 부하 시험은 성능 측정용이라 개발 빌드에만 보인다.
      ...(import.meta.env.DEV ? (["-", "view.stress"] as const) : []),
    ],
  },
  {
    label: "menu.layer",
    items: [
      "layer.new",
      "layer.duplicate",
      "layer.delete",
      "-",
      "layer.moveUp",
      "layer.moveDown",
      "layer.toggleVisible",
      "layer.toggleLock",
      "-",
      "layer.mergeDown",
      "layer.flatten",
      "-",
      "layer.next",
      "layer.previous",
    ],
  },
  {
    label: "menu.frame",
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
    label: t(label),
    entries: commandEntries(editor, items),
  }));
}

/** 명령 ID 목록을 메뉴 항목으로 바꾼다. `"-"`는 구분선이다. */
export function commandEntries(
  editor: Editor,
  items: readonly (CommandId | "-")[],
): MenuEntry[] {
  return items.map((item): MenuEntry => {
    if (item === "-") {
      return "separator";
    }
    const state = editor.commandState(item);
    return {
      key: item,
      label: commandLabel(item),
      shortcut: editor.keymap.label(item),
      checked: state.checked,
      dimmed: !state.enabled,
      run: () => editor.run(item),
    };
  });
}

/**
 * 우클릭 패널 구성. 패널은 아래 자리에서만 열리고, 나머지 자리의 우클릭은 아무것도 띄우지 않는다.
 * 캔버스는 오른쪽 버튼 동작을 설정으로 고르고(`docs/keymap.md`), 팔레트 칸은 배경색 고르기라서 패널을 두지 않는다.
 */
const LAYER_CONTEXT_ITEMS: (CommandId | "-")[] = [
  "layer.new",
  "layer.duplicate",
  "layer.delete",
  "-",
  "layer.moveUp",
  "layer.moveDown",
  "layer.toggleVisible",
  "layer.toggleLock",
  "-",
  "layer.mergeDown",
  "layer.flatten",
];

const FRAME_CONTEXT_ITEMS: (CommandId | "-")[] = [
  "frame.new",
  "frame.duplicate",
  "frame.delete",
  "-",
  "frame.play",
];

/** 레이어 줄의 우클릭 패널. 우클릭한 레이어가 이미 골라진 상태에서 연다. */
export function layerContextMenu(
  editor: Editor,
  rename: () => void,
): MenuEntry[] {
  return [
    {
      key: "layer.rename",
      label: t("menu.rename"),
      dimmed: false,
      run: rename,
    },
    "separator",
    ...commandEntries(editor, LAYER_CONTEXT_ITEMS),
  ];
}

/** 프레임 썸네일의 우클릭 패널. 우클릭한 프레임이 이미 골라진 상태에서 연다. */
export function frameContextMenu(editor: Editor): MenuEntry[] {
  return commandEntries(editor, FRAME_CONTEXT_ITEMS);
}

/** 도구 옵션 줄의 칸 격자 단추를 우클릭했을 때. */
export function gridContextMenu(editor: Editor): MenuEntry[] {
  return commandEntries(editor, ["view.tileGrid", "view.gridSettings"]);
}

/** 도구 옵션 줄의 배율을 누르면 뜨는 확대 단계 목록. */
export function zoomMenu(editor: Editor): MenuEntry[] {
  return commandEntries(
    editor,
    ZOOM_PRESETS.map((zoom) => `view.zoom${zoom}` as const),
  );
}

/** 창 가장자리에서 떨어뜨릴 거리(px). */
const MENU_MARGIN = 4;

/**
 * 패널 왼쪽 위 위치. 마우스 위치에 두되, 창 밖으로 나가면 반대쪽으로 펼치고 그래도 넘치면 창 안에 붙인다.
 */
export function placeMenu(
  point: { x: number; y: number },
  size: { width: number; height: number },
  view: { width: number; height: number },
): { x: number; y: number } {
  const place = (at: number, length: number, limit: number) => {
    if (at + length <= limit - MENU_MARGIN) return at;
    if (at - length >= MENU_MARGIN) return at - length;
    return Math.max(MENU_MARGIN, limit - MENU_MARGIN - length);
  };
  return {
    x: place(point.x, size.width, view.width),
    y: place(point.y, size.height, view.height),
  };
}

/** 버튼 툴팁. 단축키가 있으면 괄호로 붙인다. */
export function commandTitle(editor: Editor, id: CommandId): string {
  const shortcut = editor.keymap.label(id);
  const label = commandLabel(id);
  return shortcut ? `${label} (${shortcut})` : label;
}

/** 다음으로 고를 수 있는 항목 번호. 구분선과 흐린 항목은 건너뛴다. 없으면 `null`. */
export function stepHighlight(
  entries: readonly MenuEntry[],
  from: number | null,
  delta: 1 | -1,
): number | null {
  const count = entries.length;
  let index = from ?? (delta > 0 ? -1 : count);
  for (let step = 0; step < count; step++) {
    index = (index + delta + count) % count;
    const entry = entries[index]!;
    if (entry !== "separator" && !entry.dimmed) return index;
  }
  return null;
}
