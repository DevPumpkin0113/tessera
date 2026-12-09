import { describe, expect, it } from "vitest";
import { BLACK, rgba, TRANSPARENT, WHITE } from "./color";
import { compositeFrame, compositePixel } from "./composite";
import { Document } from "./document";
import { PixelImage } from "./image";

function paintAt(document: Document, x: number, y: number, color = BLACK) {
  document.beginEdit();
  document.setPixel({ x, y }, color);
  document.endEdit();
}

describe("composite", () => {
  it("keeps a single layer's colors exactly, including translucent ones", () => {
    const document = Document.blank(2, 1);
    paintAt(document, 0, 0, rgba(10, 200, 30, 77));
    expect(compositePixel(document, 0, { x: 0, y: 0 })).toEqual(
      rgba(10, 200, 30, 77),
    );
    expect(compositePixel(document, 0, { x: 1, y: 0 })).toEqual(TRANSPARENT);
  });

  it("puts upper layers over lower ones and skips hidden layers", () => {
    const document = Document.blank(1, 1);
    paintAt(document, 0, 0, WHITE);
    document.addLayer();
    paintAt(document, 0, 0, rgba(0, 0, 0, 128));
    const mixed = compositePixel(document, 0, { x: 0, y: 0 })!;
    expect(mixed.a).toBe(255);
    expect(mixed.r).toBe(127);
    document.setLayerVisible(1, false);
    expect(compositePixel(document, 0, { x: 0, y: 0 })).toEqual(WHITE);
  });

  it("multiplies a layer's alpha by its opacity", () => {
    const document = Document.blank(1, 1);
    paintAt(document, 0, 0, rgba(10, 20, 30, 200));
    document.setLayerOpacity(0, 51);
    expect(compositePixel(document, 0, { x: 0, y: 0 })).toEqual(
      rgba(10, 20, 30, 40),
    );
  });

  it("shows floating pixels on the active layer", () => {
    const document = Document.blank(3, 1);
    const image = new PixelImage(1, 1);
    image.setAt(0, WHITE);
    const frame = compositeFrame(document, 0, {
      floating: { image, x: 2, y: 0 },
    });
    expect(frame.get({ x: 2, y: 0 })).toEqual(WHITE);
    expect(frame.get({ x: 0, y: 0 })).toEqual(TRANSPARENT);
  });

  it("draws neighbouring frames faintly for onion skin", () => {
    const document = Document.blank(1, 1);
    paintAt(document, 0, 0);
    document.addFrame();
    expect(compositeFrame(document, 1).get({ x: 0, y: 0 })!.a).toBe(0);
    expect(
      compositeFrame(document, 1, { onionOpacity: 0.5 }).get({ x: 0, y: 0 })!.a,
    ).toBe(128);
  });
});
