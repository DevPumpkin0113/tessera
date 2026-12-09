import { describe, expect, it } from "vitest";
import { BLACK, type Rgba, TRANSPARENT, WHITE } from "./color";
import { Document } from "./document";

function paint(document: Document, pixels: [number, number][], color: Rgba) {
  document.beginEdit();
  for (const [x, y] of pixels) document.setPixel({ x, y }, color);
  document.endEdit();
}

const pixel = (document: Document, x: number, y: number) =>
  document.image.get({ x, y });

describe("Document", () => {
  it("accumulates and resets the dirty rect", () => {
    const document = Document.blank(8, 8);
    document.setPixel({ x: 1, y: 1 }, BLACK);
    document.setPixel({ x: 5, y: 3 }, BLACK);
    expect(document.takeDirty()).toEqual({ x: 1, y: 1, width: 5, height: 3 });
    expect(document.takeDirty()).toBeNull();
  });

  it("does not mark an unchanged pixel dirty", () => {
    const document = Document.blank(2, 2);
    document.setPixel({ x: 0, y: 0 }, TRANSPARENT);
    expect(document.takeDirty()).toBeNull();
  });

  it("undoes a whole edit and redoes it", () => {
    const document = Document.blank(4, 4);
    paint(
      document,
      [
        [0, 0],
        [1, 0],
      ],
      BLACK,
    );
    paint(document, [[2, 0]], WHITE);

    expect(document.undo()).toBe(true);
    expect(pixel(document, 2, 0)).toEqual(TRANSPARENT);
    expect(pixel(document, 1, 0)).toEqual(BLACK);

    expect(document.undo()).toBe(true);
    expect(pixel(document, 0, 0)).toEqual(TRANSPARENT);
    expect(document.undo()).toBe(false);

    expect(document.redo()).toBe(true);
    expect(pixel(document, 1, 0)).toEqual(BLACK);
    expect(pixel(document, 2, 0)).toEqual(TRANSPARENT);
  });

  it("restores the original of a pixel painted twice in one edit", () => {
    const document = Document.blank(2, 2);
    document.beginEdit();
    document.setPixel({ x: 0, y: 0 }, BLACK);
    document.setPixel({ x: 0, y: 0 }, WHITE);
    document.endEdit();
    document.undo();
    expect(pixel(document, 0, 0)).toEqual(TRANSPARENT);
    document.redo();
    expect(pixel(document, 0, 0)).toEqual(WHITE);
  });

  it("clears redo on a new edit", () => {
    const document = Document.blank(2, 2);
    paint(document, [[0, 0]], BLACK);
    document.undo();
    paint(document, [[1, 1]], BLACK);
    expect(document.redo()).toBe(false);
  });

  it("does not record an edit that changes nothing", () => {
    const document = Document.blank(2, 2);
    document.beginEdit();
    document.setPixel({ x: 0, y: 0 }, BLACK);
    document.setPixel({ x: 0, y: 0 }, TRANSPARENT);
    expect(document.endEdit()).toBe(false);
    expect(document.canUndo()).toBe(false);
  });

  it("blocks undo while editing", () => {
    const document = Document.blank(2, 2);
    paint(document, [[0, 0]], BLACK);
    document.beginEdit();
    expect(document.undo()).toBe(false);
    document.endEdit();
    expect(document.undo()).toBe(true);
  });

  it("tracks the save point through undo", () => {
    const document = Document.blank(2, 2);
    expect(document.isModified()).toBe(false);
    paint(document, [[0, 0]], BLACK);
    expect(document.isModified()).toBe(true);
    document.markSaved();
    expect(document.isModified()).toBe(false);
    document.undo();
    expect(document.isModified()).toBe(true);
    document.redo();
    expect(document.isModified()).toBe(false);
  });
});
