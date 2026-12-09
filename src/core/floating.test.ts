import { describe, expect, it } from "vitest";
import { BLACK, TRANSPARENT, WHITE } from "./color";
import { Document } from "./document";
import { clearPixels, copyPixels, stampPixels } from "./floating";
import { Mask } from "./mask";

describe("floating pixels", () => {
  it("lifts selected pixels, moves them and undoes as one step", () => {
    const document = Document.blank(4, 1);
    document.beginEdit();
    document.setPixel({ x: 0, y: 0 }, BLACK);
    document.setPixel({ x: 3, y: 0 }, WHITE);
    document.endEdit();

    const mask = Mask.rect(4, 1, { x: 0, y: 0, width: 2, height: 1 });
    const floating = copyPixels(document, mask)!;
    expect(floating).toMatchObject({ x: 0, y: 0 });
    expect(floating.image.width).toBe(2);

    document.beginEdit();
    clearPixels(document, mask);
    stampPixels(document, { ...floating, x: 2 });
    document.endEdit();
    const row = () =>
      [0, 1, 2, 3].map((x) => document.activeCel()!.get({ x, y: 0 }));
    // 투명한 칸은 아래(흰색)를 덮지 않는다.
    expect(row()).toEqual([TRANSPARENT, TRANSPARENT, BLACK, WHITE]);

    document.undo();
    expect(row()).toEqual([BLACK, TRANSPARENT, TRANSPARENT, WHITE]);
  });

  it("copies nothing from an empty selection or cel", () => {
    const document = Document.blank(2, 2);
    expect(
      copyPixels(
        document,
        Mask.rect(2, 2, { x: 0, y: 0, width: 2, height: 2 }),
      ),
    ).toBeNull();
  });
});
