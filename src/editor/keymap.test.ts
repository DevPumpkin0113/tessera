import { describe, expect, it } from "vitest";
import {
  DEFAULT_BINDINGS,
  formatChord,
  type KeyInput,
  Keymap,
  parseChord,
} from "./keymap";

const key = (code: string, mods: Partial<KeyInput> = {}): KeyInput => ({
  code,
  ctrl: false,
  shift: false,
  alt: false,
  repeat: false,
  ...mods,
});

const defaults = new Keymap(DEFAULT_BINDINGS);

describe("Keymap", () => {
  it("finds commands by physical key and modifiers", () => {
    expect(defaults.commandFor(key("KeyZ", { ctrl: true }))).toBe("edit.undo");
    expect(defaults.commandFor(key("KeyZ", { ctrl: true, shift: true }))).toBe(
      "edit.redo",
    );
    expect(defaults.commandFor(key("Quote", { ctrl: true, shift: true }))).toBe(
      "view.grid",
    );
    expect(defaults.commandFor(key("KeyK", { alt: true }))).toBeNull();
  });

  it("follows Aseprite defaults", () => {
    expect(defaults.commandFor(key("KeyG"))).toBe("tool.fill");
    expect(defaults.commandFor(key("KeyU", { shift: true }))).toBe(
      "tool.ellipse",
    );
    expect(defaults.commandFor(key("KeyN", { alt: true }))).toBe(
      "frame.duplicate",
    );
    expect(defaults.commandFor(key("KeyK", { ctrl: true }))).toBe(
      "file.settings",
    );
  });

  it("runs the first command that can run when a key has several", () => {
    const left = key("ArrowLeft");
    expect(defaults.commandFor(left, (id) => id !== "edit.nudgeLeft")).toBe(
      "frame.previous",
    );
    expect(defaults.commandFor(left)).toBe("edit.nudgeLeft");
    expect(defaults.commandFor(key("Enter"), (id) => id === "frame.play")).toBe(
      "frame.play",
    );
    // 아무것도 실행할 수 없으면 첫 후보로 키를 받아 둔다.
    expect(defaults.commandFor(key("Enter"), () => false)).toBe("edit.apply");
  });

  it("does not repeat one-shot commands while a key is held", () => {
    expect(
      defaults.commandFor(key("KeyS", { ctrl: true, repeat: true })),
    ).toBeNull();
    expect(defaults.commandFor(key("KeyZ", { ctrl: true, repeat: true }))).toBe(
      "edit.undo",
    );
  });

  it("lets user settings replace a command's keys and steal keys from others", () => {
    const { keymap, problems } = Keymap.withOverrides(DEFAULT_BINDINGS, {
      "tool.pencil": "P",
      "tool.fill": ["B"],
      "color.swap": [],
    });
    expect(problems).toEqual([]);
    expect(keymap.commandFor(key("KeyP"))).toBe("tool.pencil");
    expect(keymap.commandFor(key("KeyB"))).toBe("tool.fill");
    expect(keymap.commandFor(key("KeyX"))).toBeNull();
    expect(keymap.chordsFor("tool.pencil")).toEqual(["KeyP"]);
  });

  it("reports unreadable settings and keeps the rest", () => {
    const { keymap, problems } = Keymap.withOverrides(DEFAULT_BINDINGS, {
      "no.such": "A",
      "tool.hand": "Hyper+H",
      "tool.line": 3,
      "tool.text": "T",
    });
    expect(problems).toHaveLength(3);
    expect(keymap.commandFor(key("KeyT"))).toBe("tool.text");
    expect(Keymap.withOverrides(DEFAULT_BINDINGS, []).problems).toHaveLength(1);
  });
});

describe("chords", () => {
  it("normalizes modifier order and friendly key names", () => {
    expect(parseChord("shift+ctrl+z")).toBe("Ctrl+Shift+KeyZ");
    expect(parseChord("Ctrl+'")).toBe("Ctrl+Quote");
    expect(parseChord("Ctrl++")).toBe("Ctrl+Equal");
    expect(parseChord("F5")).toBe("F5");
    expect(parseChord("Ctrl+")).toBeNull();
  });

  it("formats chords for menus", () => {
    expect(formatChord("Ctrl+Shift+KeyZ")).toBe("Ctrl+Shift+Z");
    expect(formatChord("Ctrl+Shift+Quote")).toBe("Ctrl+Shift+'");
    expect(formatChord("Digit1")).toBe("1");
    expect(formatChord("Escape")).toBe("Esc");
  });
});
