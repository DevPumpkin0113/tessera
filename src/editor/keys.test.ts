import { describe, expect, it } from "vitest";
import { commandForKey, type KeyInput } from "./keys";

const key = (code: string, mods: Partial<KeyInput> = {}): KeyInput => ({
  code,
  ctrl: false,
  shift: false,
  alt: false,
  repeat: false,
  ...mods,
});

describe("commandForKey", () => {
  it("maps number keys to Aseprite zoom steps", () => {
    expect(commandForKey(key("Digit1"))).toEqual({ kind: "zoomTo", zoom: 1 });
    expect(commandForKey(key("Digit6"))).toEqual({ kind: "zoomTo", zoom: 32 });
    expect(commandForKey(key("Digit7"))).toBeNull();
    expect(commandForKey(key("Digit0"))).toBeNull();
  });

  it("maps undo and both redo keys", () => {
    expect(commandForKey(key("KeyZ", { ctrl: true }))).toEqual({
      kind: "undo",
    });
    expect(commandForKey(key("KeyZ", { ctrl: true, shift: true }))).toEqual({
      kind: "redo",
    });
    expect(commandForKey(key("KeyY", { ctrl: true }))).toEqual({
      kind: "redo",
    });
  });

  it("toggles the grid with Ctrl+Shift+' regardless of the shifted character", () => {
    expect(commandForKey(key("Quote", { ctrl: true, shift: true }))).toEqual({
      kind: "toggleGrid",
    });
    expect(commandForKey(key("Quote", { ctrl: true }))).toBeNull();
  });

  it("does not repeat file commands while the key is held", () => {
    expect(commandForKey(key("KeyS", { ctrl: true }))).toEqual({
      kind: "save",
    });
    expect(commandForKey(key("KeyS", { ctrl: true, shift: true }))).toEqual({
      kind: "saveAs",
    });
    expect(commandForKey(key("KeyS", { ctrl: true, repeat: true }))).toBeNull();
    expect(commandForKey(key("KeyZ", { ctrl: true, repeat: true }))).toEqual({
      kind: "undo",
    });
  });

  it("ignores tool keys with modifiers", () => {
    expect(commandForKey(key("KeyB"))).toEqual({
      kind: "tool",
      tool: "pencil",
    });
    expect(commandForKey(key("KeyB", { alt: true }))).toBeNull();
    expect(commandForKey(key("KeyB", { shift: true }))).toBeNull();
  });
});
