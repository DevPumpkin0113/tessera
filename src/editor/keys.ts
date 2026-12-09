/** 단축키 해석. `docs/aseprite-behavior.md`의 키 배치를 따른다. */

/** 숫자 키 1~6이 고르는 확대 단계(캔버스 픽셀당 장치 픽셀). Aseprite의 100~3200%에 해당한다. */
const NUMBER_KEY_ZOOMS = [1, 2, 4, 8, 16, 32];

export type Command =
  | { kind: "undo" }
  | { kind: "redo" }
  | { kind: "zoomStep"; steps: number }
  | { kind: "zoomTo"; zoom: number }
  | { kind: "fit" }
  | { kind: "toggleGrid" }
  | { kind: "newSprite" }
  | { kind: "open" }
  | { kind: "save" }
  | { kind: "saveAs" }
  | { kind: "tool"; tool: "pencil" | "eraser" | "eyedropper" };

export interface KeyInput {
  /** `KeyboardEvent.code`. 자판 배치나 Shift와 상관없는 물리 키다. */
  readonly code: string;
  readonly ctrl: boolean;
  readonly shift: boolean;
  readonly alt: boolean;
  /** 키를 누르고 있어 반복된 입력. */
  readonly repeat: boolean;
}

export function commandForKey(key: KeyInput): Command | null {
  if (key.ctrl && !key.alt) {
    return ctrlCommand(key);
  }
  if (key.ctrl || key.alt || key.shift) {
    return null;
  }
  switch (key.code) {
    case "KeyB":
      return { kind: "tool", tool: "pencil" };
    case "KeyE":
      return { kind: "tool", tool: "eraser" };
    case "KeyI":
      return { kind: "tool", tool: "eyedropper" };
  }
  const digit = /^(?:Digit|Numpad)([1-9])$/.exec(key.code)?.[1];
  const zoom = digit ? NUMBER_KEY_ZOOMS[Number(digit) - 1] : undefined;
  return zoom ? { kind: "zoomTo", zoom } : null;
}

function ctrlCommand({ code, shift, repeat }: KeyInput): Command | null {
  switch (code) {
    case "KeyZ":
      return shift ? { kind: "redo" } : { kind: "undo" };
    case "KeyY":
      return shift ? null : { kind: "redo" };
    case "Equal":
    case "NumpadAdd":
      return { kind: "zoomStep", steps: 1 };
    case "Minus":
    case "NumpadSubtract":
      return shift ? null : { kind: "zoomStep", steps: -1 };
    case "Digit0":
    case "Numpad0":
      return shift ? null : { kind: "fit" };
    case "Quote":
      return shift ? { kind: "toggleGrid" } : null;
  }
  // 파일 명령은 키를 누르고 있을 때 반복하지 않는다.
  if (repeat) {
    return null;
  }
  switch (code) {
    case "KeyN":
      return shift ? null : { kind: "newSprite" };
    case "KeyO":
      return shift ? null : { kind: "open" };
    case "KeyS":
      return shift ? { kind: "saveAs" } : { kind: "save" };
  }
  return null;
}
