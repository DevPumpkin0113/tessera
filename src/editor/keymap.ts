/**
 * 단축키 표. 명령(`commands.ts`)마다 키 조합을 붙인다.
 *
 * - 키는 `KeyboardEvent.code`(물리 키)로 적는다. 자판 배치나 Shift로 바뀐 글자와 상관없게.
 * - 기본값은 Aseprite 기본 키를 따른다. 사용자 설정 파일(`keymap.json`)이 명령별로 덮어쓴다.
 * - 조합은 `Ctrl+Alt+Shift+코드` 순서로 정규화해 비교한다.
 */

import { type CommandId, COMMANDS, isCommandId } from "./commands";

export interface KeyInput {
  /** `KeyboardEvent.code`. */
  readonly code: string;
  readonly ctrl: boolean;
  readonly shift: boolean;
  readonly alt: boolean;
  /** 키를 누르고 있어 반복된 입력. */
  readonly repeat: boolean;
}

/** 정규화한 키 조합. 예: `Ctrl+Shift+KeyZ`. */
export type Chord = string;

type Bindings = Partial<Record<CommandId, readonly Chord[]>>;

/**
 * 기본 키. Aseprite 기본 키(`data/gui.xml`)를 따른다(2026-12-09 사용자 결정). tessera에만 있는 명령
 * (칸 격자 설정, 회전, 레이어 순서 등)은 Aseprite에 비슷한 키가 없으면 따로 정하거나 비워 둔다.
 * 비어 있는 명령은 메뉴·버튼으로만 쓴다.
 *
 * 한 키를 여러 명령에 붙일 수 있다. 적은 순서대로 후보가 되고 지금 실행할 수 있는 첫 명령이 실행된다.
 * Aseprite처럼 화살표는 선택이 있으면 선택 이동, 없으면 프레임·레이어 이동이고, Enter는 변형 중이면
 * 적용, 아니면 재생이다. 그래서 선택·변형 명령을 일반 명령보다 먼저 적는다.
 */
export const DEFAULT_BINDINGS: Bindings = {
  "file.new": ["Ctrl+KeyN"],
  "file.open": ["Ctrl+KeyO"],
  "file.openFolder": ["Ctrl+Shift+KeyO"],
  "file.save": ["Ctrl+KeyS"],
  "file.saveAs": ["Ctrl+Shift+KeyS"],
  "file.exportPng": ["Ctrl+Alt+Shift+KeyS"],
  "file.close": ["Ctrl+KeyW"],
  "file.nextTab": ["Ctrl+Tab", "Ctrl+PageDown"],
  "file.previousTab": ["Ctrl+Shift+Tab", "Ctrl+PageUp"],
  "file.settings": ["Ctrl+KeyK"],
  "file.exit": ["Ctrl+KeyQ"],

  "edit.undo": ["Ctrl+KeyZ"],
  "edit.redo": ["Ctrl+KeyY", "Ctrl+KeyR", "Ctrl+Shift+KeyZ"],
  "edit.cut": ["Ctrl+KeyX", "Shift+Delete"],
  "edit.copy": ["Ctrl+KeyC", "Ctrl+Insert"],
  "edit.paste": ["Ctrl+KeyV", "Shift+Insert"],
  "edit.delete": ["Delete", "Backspace"],
  "edit.selectAll": ["Ctrl+KeyA"],
  "edit.deselect": ["Ctrl+KeyD"],
  "edit.apply": ["Enter", "NumpadEnter"],
  "edit.cancel": ["Escape"],
  "edit.flipHorizontal": ["Shift+KeyH"],
  "edit.flipVertical": ["Shift+KeyV"],
  // Aseprite에는 회전 기본 키가 없다. 겹치는 키가 없어 tessera 키를 둔다.
  "edit.rotateClockwise": ["Shift+KeyR"],
  "edit.rotateCounterclockwise": ["Alt+Shift+KeyR"],
  "edit.nudgeLeft": ["ArrowLeft"],
  "edit.nudgeRight": ["ArrowRight"],
  "edit.nudgeUp": ["ArrowUp"],
  "edit.nudgeDown": ["ArrowDown"],
  "edit.nudgeLeftFar": ["Shift+ArrowLeft"],
  "edit.nudgeRightFar": ["Shift+ArrowRight"],
  "edit.nudgeUpFar": ["Shift+ArrowUp"],
  "edit.nudgeDownFar": ["Shift+ArrowDown"],

  "frame.play": ["Enter", "NumpadEnter"],
  "frame.previous": ["ArrowLeft"],
  "frame.next": ["ArrowRight"],
  "frame.new": ["Alt+KeyB"],
  "frame.duplicate": ["Alt+KeyN", "Alt+KeyD"],
  "frame.delete": ["Alt+KeyC"],
  "layer.next": ["ArrowUp"],
  "layer.previous": ["ArrowDown"],
  "layer.new": ["Shift+KeyN"],
  "layer.toggleVisible": ["Shift+KeyX"],
  "layer.mergeDown": ["Ctrl+KeyE"],

  "view.grid": ["Ctrl+Shift+Quote"],
  "view.tileGrid": ["Ctrl+Quote"],
  "view.onionSkin": ["F3"],
  "view.preview": ["F7"],
  "view.filePanel": ["Ctrl+Shift+KeyE"],
  // 숫자판 키는 Aseprite 목록에 없지만 겹치는 키가 없어 함께 둔다.
  "view.zoomIn": ["Ctrl+Equal", "Ctrl+Shift+Equal", "Ctrl+NumpadAdd"],
  "view.zoomOut": ["Ctrl+Minus", "Ctrl+NumpadSubtract"],
  "view.fit": ["Ctrl+Digit0", "Ctrl+Numpad0"],
  "view.zoom0.5": ["Backquote"],
  "view.zoom1": ["Digit1", "Numpad1"],
  "view.zoom2": ["Digit2", "Numpad2"],
  "view.zoom4": ["Digit3", "Numpad3"],
  "view.zoom8": ["Digit4", "Numpad4"],
  "view.zoom16": ["Digit5", "Numpad5"],
  "view.zoom32": ["Digit6", "Numpad6"],

  "color.swap": ["KeyX"],
  "brush.bigger": ["Equal", "Shift+Equal", "NumpadAdd"],
  "brush.smaller": ["Minus", "NumpadSubtract"],

  "tool.select": ["KeyM"],
  "tool.lasso": ["KeyQ"],
  "tool.magicWand": ["KeyW"],
  "tool.pencil": ["KeyB"],
  "tool.eraser": ["KeyE"],
  "tool.eyedropper": ["KeyI"],
  "tool.hand": ["KeyH"],
  "tool.move": ["KeyV"],
  "tool.fill": ["KeyG"],
  "tool.line": ["KeyL"],
  "tool.rectangle": ["KeyU"],
  "tool.ellipse": ["Shift+KeyU"],
  "tool.text": ["KeyT"],
};

const MODIFIERS = ["Ctrl", "Alt", "Shift"] as const;

export function chordOf(key: KeyInput): Chord {
  const parts: string[] = [];
  if (key.ctrl) parts.push("Ctrl");
  if (key.alt) parts.push("Alt");
  if (key.shift) parts.push("Shift");
  parts.push(key.code);
  return parts.join("+");
}

/**
 * 설정 파일에 적은 조합을 읽는다. `Ctrl+Shift+Z`처럼 글자나 숫자 하나로 적어도 되고
 * `KeyZ`, `Quote` 같은 코드 이름을 그대로 적어도 된다. 형식이 틀리면 `null`.
 */
export function parseChord(text: string): Chord | null {
  const parts = text.split("+").map((part) => part.trim());
  // `Ctrl++`처럼 + 자체를 적은 경우
  if (parts.length >= 2 && parts.at(-1) === "" && parts.at(-2) === "") {
    parts.splice(-2, 2, "Equal");
  }
  const code = parts.pop();
  if (!code) {
    return null;
  }
  const modifiers = new Set<string>();
  for (const part of parts) {
    const modifier = MODIFIERS.find(
      (m) => m.toLowerCase() === part.toLowerCase(),
    );
    if (!modifier) {
      return null;
    }
    modifiers.add(modifier);
  }
  const normalized = normalizeCode(code);
  if (!normalized) {
    return null;
  }
  return [...MODIFIERS.filter((m) => modifiers.has(m)), normalized].join("+");
}

function normalizeCode(code: string): string | null {
  if (/^[a-z]$/i.test(code)) return `Key${code.toUpperCase()}`;
  if (/^[0-9]$/.test(code)) return `Digit${code}`;
  const symbol = SYMBOL_CODES[code];
  if (symbol) return symbol;
  return /^[A-Za-z][A-Za-z0-9]*$/.test(code) ? code : null;
}

const SYMBOL_CODES: Record<string, string> = {
  "'": "Quote",
  "=": "Equal",
  "-": "Minus",
  ",": "Comma",
  ".": "Period",
  "/": "Slash",
  ";": "Semicolon",
  "[": "BracketLeft",
  "]": "BracketRight",
  "\\": "Backslash",
  "`": "Backquote",
};

const CODE_LABELS: Record<string, string> = {
  Quote: "'",
  Equal: "=",
  Minus: "-",
  Comma: ",",
  Period: ".",
  Slash: "/",
  Semicolon: ";",
  BracketLeft: "[",
  BracketRight: "]",
  Backslash: "\\",
  Backquote: "`",
  NumpadAdd: "Num +",
  NumpadSubtract: "Num -",
  NumpadEnter: "Num Enter",
  Escape: "Esc",
  ArrowLeft: "Left",
  ArrowRight: "Right",
  ArrowUp: "Up",
  ArrowDown: "Down",
};

/** 메뉴·툴팁에 보일 글자. `Ctrl+Shift+KeyZ` → `Ctrl+Shift+Z`. */
export function formatChord(chord: Chord): string {
  const parts = chord.split("+");
  const code = parts.pop()!;
  const label =
    CODE_LABELS[code] ??
    code
      .replace(/^Key/, "")
      .replace(/^Digit/, "")
      .replace(/^Numpad(\d)$/, "Num $1");
  return [...parts, label].join("+");
}

export class Keymap {
  /** 키마다 후보 명령(적은 순서). */
  private readonly byChord = new Map<Chord, CommandId[]>();
  private readonly byCommand = new Map<CommandId, Chord[]>();

  constructor(bindings: Bindings) {
    for (const [id, chords] of Object.entries(bindings) as [
      CommandId,
      readonly Chord[],
    ][]) {
      for (const chord of chords) {
        this.bind(id, chord);
      }
    }
  }

  /**
   * 기본값에 사용자 설정을 덮어쓴다. 설정은 `{ "명령 ID": "키" | ["키", ...] }`이고,
   * 적은 명령은 기본 키를 버리고 적은 키만 쓴다. 빈 배열이면 키를 뗀다.
   * 읽지 못한 항목은 건너뛰고 `problems`에 적는다.
   */
  static withOverrides(
    defaults: Bindings,
    overrides: unknown,
  ): { keymap: Keymap; problems: string[] } {
    const problems: string[] = [];
    const merged: Partial<Record<CommandId, Chord[]>> = {};
    for (const [id, chords] of Object.entries(defaults) as [
      CommandId,
      readonly Chord[],
    ][]) {
      merged[id] = [...chords];
    }
    if (
      overrides === null ||
      typeof overrides !== "object" ||
      Array.isArray(overrides)
    ) {
      problems.push("keymap.json must be an object of command id → key(s).");
      return { keymap: new Keymap(merged), problems };
    }
    for (const [id, value] of Object.entries(overrides)) {
      if (!isCommandId(id)) {
        problems.push(`Unknown command "${id}".`);
        continue;
      }
      const texts = typeof value === "string" ? [value] : value;
      if (
        !Array.isArray(texts) ||
        texts.some((text) => typeof text !== "string")
      ) {
        problems.push(`"${id}" must be a key or a list of keys.`);
        continue;
      }
      const chords: Chord[] = [];
      for (const text of texts as string[]) {
        const chord = parseChord(text);
        if (chord) {
          chords.push(chord);
        } else {
          problems.push(`Could not read key "${text}" for "${id}".`);
        }
      }
      // 같은 키를 쓰던 다른 명령에서는 그 키를 뗀다.
      for (const other of Object.keys(merged) as CommandId[]) {
        merged[other] = merged[other]!.filter(
          (chord) => !chords.includes(chord),
        );
      }
      merged[id] = chords;
    }
    return { keymap: new Keymap(merged), problems };
  }

  /**
   * 키에 붙은 명령. 후보가 여럿이면 `canRun`을 통과하는 첫 명령, 하나도 없으면 첫 후보를 돌려준다
   * (실행할 수 없는 명령이어도 키를 받아 두어 브라우저 기본 동작이 일어나지 않게).
   */
  commandFor(
    key: KeyInput,
    canRun: (id: CommandId) => boolean = () => true,
  ): CommandId | null {
    const candidates = (this.byChord.get(chordOf(key)) ?? []).filter(
      (id) => !key.repeat || COMMANDS[id].repeat,
    );
    return candidates.find(canRun) ?? candidates[0] ?? null;
  }

  chordsFor(id: CommandId): readonly Chord[] {
    return this.byCommand.get(id) ?? [];
  }

  /** 메뉴·툴팁에 보일 첫 번째 키. 없으면 `undefined`. */
  /** 명령에 붙은 모든 키의 표시 이름. */
  labels(id: CommandId): string[] {
    return this.chordsFor(id).map(formatChord);
  }

  label(id: CommandId): string | undefined {
    const chord = this.chordsFor(id)[0];
    return chord ? formatChord(chord) : undefined;
  }

  private bind(id: CommandId, chord: Chord): void {
    const candidates = this.byChord.get(chord) ?? [];
    if (!candidates.includes(id)) this.byChord.set(chord, [...candidates, id]);
    this.byCommand.set(id, [...this.chordsFor(id), chord]);
  }
}
