import { describe, expect, it } from "vitest";
import { Document } from "./document";
import { PixelImage } from "./image";
import { documentFromSprite, spriteFromDocument } from "./sprite";

const RED = { r: 255, g: 0, b: 0, a: 255 };

describe("sprite conversion", () => {
  it("keeps layers, frames, cels and palette", () => {
    const document = Document.blank(2, 2);
    document.beginEdit();
    document.setPixel({ x: 1, y: 0 }, RED);
    document.endEdit();
    document.addFrame();
    document.setFrameDuration(1, 250);
    document.addLayer();
    document.renameLayer(1, "Top");
    document.setLayerVisible(1, false);
    document.setLayerOpacity(1, 128);
    document.setLayerLocked(1, true);

    const sprite = spriteFromDocument(document, [RED]);
    expect(sprite.layers).toEqual([
      { name: "Layer 1", visible: true, opacity: 255, locked: false },
      { name: "Top", visible: false, opacity: 128, locked: true },
    ]);
    expect(sprite.durations).toEqual([100, 250]);
    expect(sprite.cels.map((cel) => [cel.layer, cel.frame])).toEqual([[0, 0]]);
    expect(sprite.palette).toEqual([RED]);

    const restored = documentFromSprite(sprite);
    expect(restored.layers.map((layer) => layer.name)).toEqual([
      "Layer 1",
      "Top",
    ]);
    expect(restored.layers[1].visible).toBe(false);
    expect(restored.layers[1].opacity).toBe(128);
    expect(restored.layers[1].locked).toBe(true);
    expect(restored.layers[0].locked).toBe(false);
    expect(restored.frames.map((frame) => frame.duration)).toEqual([100, 250]);
    expect(restored.cel(0, 0)?.get({ x: 1, y: 0 })).toEqual(RED);
    expect(restored.cel(0, 1)).toBeNull();
    expect(restored.isModified()).toBe(false);
  });

  it("rejects cels outside the layers and frames", () => {
    const image = new PixelImage(1, 1);
    expect(() =>
      documentFromSprite({
        width: 1,
        height: 1,
        layers: [{ name: "a", visible: true, opacity: 255 }],
        durations: [100],
        cels: [{ layer: 0, frame: 1, image }],
        palette: [],
      }),
    ).toThrow();
  });
});
