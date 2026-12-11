import { describe, expect, it } from "vitest";
import { BLACK, type Rgba, TRANSPARENT, WHITE } from "./color";
import { Document } from "./document";
import { Mask } from "./mask";

function paint(document: Document, pixels: [number, number][], color: Rgba) {
  document.beginEdit();
  for (const [x, y] of pixels) document.setPixel({ x, y }, color);
  document.endEdit();
}

const pixel = (document: Document, x: number, y: number) =>
  document.activeCel()?.get({ x, y }) ?? TRANSPARENT;

describe("Document", () => {
  it("accumulates and resets the dirty rect", () => {
    const document = Document.blank(8, 8);
    paint(
      document,
      [
        [1, 1],
        [5, 3],
      ],
      BLACK,
    );
    expect(document.takeDirty()).toEqual({ x: 1, y: 1, width: 5, height: 3 });
    expect(document.takeDirty()).toBeNull();
  });

  it("does not create a cel for transparent paint", () => {
    const document = Document.blank(2, 2);
    paint(document, [[0, 0]], TRANSPARENT);
    expect(document.activeCel()).toBeNull();
    expect(document.takeDirty()).toBeNull();
  });

  it("creates a cel on first paint and removes it on undo", () => {
    const document = Document.blank(2, 2);
    paint(document, [[0, 0]], BLACK);
    expect(document.activeCel()).not.toBeNull();
    document.undo();
    expect(document.activeCel()).toBeNull();
    document.redo();
    expect(pixel(document, 0, 0)).toEqual(BLACK);
  });

  it("paints only inside the selection unless asked not to clip", () => {
    const document = Document.blank(4, 4);
    document.selection = Mask.rect(4, 4, { x: 0, y: 0, width: 2, height: 4 });
    document.beginEdit();
    document.setPixel({ x: 1, y: 0 }, BLACK);
    document.setPixel({ x: 2, y: 0 }, BLACK);
    document.setPixel({ x: 3, y: 0 }, BLACK, false);
    document.endEdit();
    expect(pixel(document, 1, 0)).toEqual(BLACK);
    expect(pixel(document, 2, 0)).toEqual(TRANSPARENT);
    expect(pixel(document, 3, 0)).toEqual(BLACK);
  });

  it("reverts pending pixels but keeps the edit open", () => {
    const document = Document.blank(4, 4);
    paint(document, [[0, 0]], WHITE);
    document.beginEdit();
    document.setPixel({ x: 0, y: 0 }, BLACK);
    document.setPixel({ x: 1, y: 0 }, BLACK);
    document.revertPending();
    expect(pixel(document, 0, 0)).toEqual(WHITE);
    document.setPixel({ x: 2, y: 0 }, BLACK);
    document.endEdit();
    document.undo();
    expect(pixel(document, 2, 0)).toEqual(TRANSPARENT);
    expect(pixel(document, 0, 0)).toEqual(WHITE);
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
    paint(document, [[1, 1]], WHITE);
    document.beginEdit();
    document.setPixel({ x: 0, y: 0 }, BLACK);
    document.setPixel({ x: 0, y: 0 }, TRANSPARENT);
    expect(document.endEdit()).toBe(false);
    document.undo();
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

describe("Document canvas size", () => {
  it("resizes every cel and undoes in one step", () => {
    const document = Document.blank(2, 2);
    paint(document, [[1, 1]], BLACK);
    document.addLayer();
    document.selection = Mask.rect(2, 2, { x: 0, y: 0, width: 1, height: 1 });
    expect(document.resizeCanvas(4, 3)).toBe(true);
    expect([document.width, document.height]).toEqual([4, 3]);
    expect(document.selection).toBeNull();
    const cel = document.layers[0].cels[0]!;
    expect([cel.width, cel.height]).toEqual([4, 3]);
    expect(cel.get({ x: 1, y: 1 })).toEqual(BLACK);
    document.undo();
    expect([document.width, document.height]).toEqual([2, 2]);
    expect(document.layers[0].cels[0]!.width).toBe(2);
    document.redo();
    expect(document.layers[0].cels[0]!.width).toBe(4);
  });

  it("ignores the same size", () => {
    const document = Document.blank(2, 2);
    expect(document.resizeCanvas(2, 2)).toBe(false);
    expect(document.canUndo()).toBe(false);
  });
});

describe("Document layers", () => {
  it("adds a layer above the active one and undoes it", () => {
    const document = Document.blank(2, 2);
    document.addLayer();
    expect(document.layers).toHaveLength(2);
    expect(document.activeLayer).toBe(1);
    document.undo();
    expect(document.layers).toHaveLength(1);
    expect(document.activeLayer).toBe(0);
  });

  it("keeps at least one layer", () => {
    const document = Document.blank(2, 2);
    expect(document.deleteLayer()).toBe(false);
    document.addLayer();
    expect(document.deleteLayer()).toBe(true);
    expect(document.layers).toHaveLength(1);
  });

  it("moves, renames and duplicates layers with undo", () => {
    const document = Document.blank(2, 2);
    paint(document, [[0, 0]], BLACK);
    const bottom = document.layer;
    document.duplicateLayer();
    expect(document.layer.name).toBe(`${bottom.name} copy`);
    expect(document.activeCel()).not.toBe(bottom.cels[0]);
    expect(pixel(document, 0, 0)).toEqual(BLACK);
    document.moveLayer(-1);
    expect(document.layers[1]).toBe(bottom);
    document.renameLayer(0, "Ink");
    expect(document.layers[0].name).toBe("Ink");
    document.undo();
    document.undo();
    expect(document.layers[0]).toBe(bottom);
  });

  it("records an opacity drag as one step from the value before it", () => {
    const document = Document.blank(1, 1);
    document.previewLayerOpacity(0, 200);
    document.previewLayerOpacity(0, 100);
    expect(document.layer.opacity).toBe(100);
    expect(document.canUndo()).toBe(false);
    document.setLayerOpacity(0, 90.4);
    expect(document.layer.opacity).toBe(90);
    document.undo();
    expect(document.layer.opacity).toBe(255);
    document.redo();
    expect(document.layer.opacity).toBe(90);
  });

  it("does not record an opacity drag that ends where it began", () => {
    const document = Document.blank(1, 1);
    document.previewLayerOpacity(0, 10);
    document.setLayerOpacity(0, 255);
    expect(document.layer.opacity).toBe(255);
    expect(document.canUndo()).toBe(false);
  });

  it("undoes a stroke on the layer it was made on", () => {
    const document = Document.blank(2, 2);
    document.addLayer();
    paint(document, [[0, 0]], BLACK);
    document.selectLayer(0);
    document.undo();
    expect(document.activeLayer).toBe(1);
    expect(document.activeCel()).toBeNull();
  });
});

describe("Document layer tools", () => {
  it("does not paint on a locked layer", () => {
    const document = Document.blank(2, 2);
    document.setLayerLocked(0, true);
    paint(document, [[0, 0]], BLACK);
    expect(document.activeCel()).toBeNull();
    expect(document.canUndo()).toBe(false);
    document.setLayerLocked(0, false);
    paint(document, [[0, 0]], BLACK);
    expect(pixel(document, 0, 0)).toEqual(BLACK);
  });

  it("moves a layer to another place and back on undo", () => {
    const document = Document.blank(1, 1);
    document.addLayer();
    document.addLayer();
    const names = () => document.layers.map((layer) => layer.name);
    expect(document.moveLayerTo(2, 0)).toBe(true);
    expect(names()).toEqual(["Layer 3", "Layer 1", "Layer 2"]);
    expect(document.activeLayer).toBe(0);
    document.undo();
    expect(names()).toEqual(["Layer 1", "Layer 2", "Layer 3"]);
    expect(document.activeLayer).toBe(2);
  });

  it("merges a layer down with its opacity and restores both on undo", () => {
    const document = Document.blank(2, 1);
    paint(document, [[0, 0]], WHITE);
    document.addLayer();
    paint(
      document,
      [
        [0, 0],
        [1, 0],
      ],
      BLACK,
    );
    document.setLayerOpacity(1, 0);
    // 불투명도 0인 레이어는 아래 그림을 바꾸지 않는다.
    expect(document.mergeDown()).toBe(true);
    expect(document.layers).toHaveLength(1);
    expect(pixel(document, 0, 0)).toEqual(WHITE);
    expect(pixel(document, 1, 0)).toEqual(TRANSPARENT);
    document.undo();
    document.setLayerOpacity(1, 255);
    expect(document.mergeDown()).toBe(true);
    expect(pixel(document, 0, 0)).toEqual(BLACK);
    expect(pixel(document, 1, 0)).toEqual(BLACK);
    document.undo();
    expect(document.layers).toHaveLength(2);
    expect(document.cel(0, 0)?.get({ x: 0, y: 0 })).toEqual(WHITE);
    expect(document.cel(0, 0)?.get({ x: 1, y: 0 })).toEqual(TRANSPARENT);
  });

  it("does not merge or flatten locked layers", () => {
    const document = Document.blank(1, 1);
    document.addLayer();
    document.setLayerLocked(0, true);
    expect(document.mergeDown()).toBe(false);
    expect(document.flatten()).toBe(false);
    expect(document.layers).toHaveLength(2);
  });

  it("flattens visible layers and drops hidden ones", () => {
    const document = Document.blank(2, 1);
    paint(document, [[0, 0]], WHITE);
    document.addLayer();
    paint(document, [[1, 0]], BLACK);
    document.setLayerVisible(1, false);
    expect(document.flatten()).toBe(true);
    expect(document.layers).toHaveLength(1);
    expect(pixel(document, 0, 0)).toEqual(WHITE);
    expect(pixel(document, 1, 0)).toEqual(TRANSPARENT);
    document.undo();
    expect(document.layers).toHaveLength(2);
  });

  it("shows only one layer and then all layers again", () => {
    const document = Document.blank(1, 1);
    document.addLayer();
    document.addLayer();
    const visible = () => document.layers.map((layer) => layer.visible);
    document.soloLayer(1);
    expect(visible()).toEqual([false, true, false]);
    document.soloLayer(1);
    expect(visible()).toEqual([true, true, true]);
  });
});

describe("Document frames", () => {
  it("adds empty frames and duplicates cels", () => {
    const document = Document.blank(2, 2);
    paint(document, [[0, 0]], BLACK);
    document.addFrame();
    expect(document.frames).toHaveLength(2);
    expect(document.activeFrame).toBe(1);
    expect(document.activeCel()).toBeNull();
    document.selectFrame(0);
    document.duplicateFrame();
    expect(document.activeFrame).toBe(1);
    expect(pixel(document, 0, 0)).toEqual(BLACK);
    expect(document.layer.cels).toHaveLength(3);
  });

  it("deletes a frame with its cels and restores them on undo", () => {
    const document = Document.blank(2, 2);
    document.addFrame();
    paint(document, [[1, 1]], WHITE);
    expect(document.deleteFrame()).toBe(true);
    expect(document.frames).toHaveLength(1);
    expect(document.layer.cels).toHaveLength(1);
    document.undo();
    expect(document.activeFrame).toBe(1);
    expect(pixel(document, 1, 1)).toEqual(WHITE);
  });

  it("clamps frame durations", () => {
    const document = Document.blank(2, 2);
    document.setFrameDuration(0, 0);
    expect(document.frames[0].duration).toBe(1);
    document.undo();
    expect(document.frames[0].duration).toBe(100);
  });
});

describe("Document edit groups", () => {
  it("undoes a group of edits in one step", () => {
    const document = Document.blank(4, 4);
    document.group(() => {
      paint(document, [[0, 0]], BLACK);
      document.addLayer();
      paint(document, [[1, 1]], WHITE);
    });
    expect(document.layers).toHaveLength(2);
    expect(document.undo()).toBe(true);
    expect(document.layers).toHaveLength(1);
    expect(pixel(document, 0, 0)).toEqual(TRANSPARENT);
    expect(document.canUndo()).toBe(false);
    expect(document.redo()).toBe(true);
    expect(document.layers).toHaveLength(2);
    expect(document.cel(0, 0)?.get({ x: 0, y: 0 })).toEqual(BLACK);
    expect(document.cel(1, 0)?.get({ x: 1, y: 1 })).toEqual(WHITE);
  });

  it("reverts the edits of a group that throws", () => {
    const document = Document.blank(4, 4);
    paint(document, [[3, 3]], WHITE);
    expect(() =>
      document.group(() => {
        paint(document, [[0, 0]], BLACK);
        document.addLayer();
        throw new Error("bad op");
      }),
    ).toThrow("bad op");
    expect(document.layers).toHaveLength(1);
    expect(pixel(document, 0, 0)).toEqual(TRANSPARENT);
    expect(pixel(document, 3, 3)).toEqual(WHITE);
    // 실패한 묶음은 기록에 남지 않아 실행 취소는 그 전 편집을 되돌린다.
    expect(document.undo()).toBe(true);
    expect(pixel(document, 3, 3)).toEqual(TRANSPARENT);
    expect(document.canUndo()).toBe(false);
  });
});
