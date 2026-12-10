import { describe, expect, it } from "vitest";
import { Document } from "./document";
import { applyOps, OpError, type Workspace } from "./ops";

const RED = { r: 255, g: 0, b: 0, a: 255 };
const BLUE = { r: 0, g: 0, b: 255, a: 255 };

function workspace(width = 8, height = 8): Workspace {
  return { document: Document.blank(width, height), palette: [RED, BLUE] };
}

const pixel = (ws: Workspace, x: number, y: number, layer = 0, frame = 0) =>
  ws.document.cel(layer, frame)?.get({ x, y }) ?? null;

describe("applyOps", () => {
  it("refuses to draw on a locked layer and merges layers", () => {
    const ws = workspace(2, 1);
    applyOps(ws, [
      { op: "pixels", points: [[0, 0]], color: 0 },
      { op: "addLayer", name: "top" },
      { op: "pixels", points: [[1, 0]], color: 1 },
      { op: "setLayerLocked", layer: "top", locked: true },
    ]);
    expect(() =>
      applyOps(ws, [
        { op: "pixels", layer: "top", points: [[0, 0]], color: 1 },
      ]),
    ).toThrow(/locked/);
    expect(() => applyOps(ws, [{ op: "mergeDown", layer: "top" }])).toThrow(
      /cannot merge/,
    );
    applyOps(ws, [
      { op: "setLayerLocked", layer: "top", locked: false },
      { op: "mergeDown", layer: "top" },
    ]);
    expect(ws.document.layers).toHaveLength(1);
    expect(pixel(ws, 0, 0)).toEqual(RED);
    expect(pixel(ws, 1, 0)).toEqual(BLUE);
  });

  it("draws shapes with hex and palette colors", () => {
    const ws = workspace();
    applyOps(ws, [
      { op: "line", from: [0, 0], to: [3, 0], color: "#ff0000" },
      { op: "rect", from: [0, 2], to: [2, 4], color: 1, filled: true },
      { op: "pixels", points: [[7, 7]], color: 0 },
    ]);
    expect(pixel(ws, 3, 0)).toEqual(RED);
    expect(pixel(ws, 1, 3)).toEqual(BLUE);
    expect(pixel(ws, 7, 7)).toEqual(RED);
    expect(pixel(ws, 4, 0)?.a ?? 0).toBe(0);
  });

  it("draws with a brush", () => {
    const ws = workspace();
    applyOps(ws, [
      { op: "line", from: [1, 1], to: [5, 1], color: 0, brush: 3 },
      {
        op: "pixels",
        points: [[6, 6]],
        color: 1,
        brush: { size: 2, shape: "square" },
      },
    ]);
    expect(pixel(ws, 3, 2)).toEqual(RED);
    expect(pixel(ws, 0, 0)?.a ?? 0).toBe(0);
    expect(pixel(ws, 7, 7)).toEqual(BLUE);
    expect(() =>
      applyOps(ws, [
        { op: "line", from: [0, 0], to: [1, 1], color: 0, brush: 0 },
      ]),
    ).toThrow(/brush size/);
  });

  it("fills a region and draws a grid with a legend", () => {
    const ws = workspace(4, 4);
    applyOps(ws, [
      { op: "rect", from: [0, 0], to: [3, 3], color: "#ff0000" },
      { op: "fill", at: [1, 1], color: "#0000ff" },
      {
        op: "grid",
        at: [1, 1],
        rows: ["x.", ".x"],
        legend: { x: "transparent" },
      },
    ]);
    expect(pixel(ws, 0, 0)).toEqual(RED);
    expect(pixel(ws, 2, 1)).toEqual(BLUE);
    expect(pixel(ws, 1, 1)?.a).toBe(0);
    expect(pixel(ws, 2, 2)?.a).toBe(0);
  });

  it("warns about grid rows of different lengths and cells off the canvas", () => {
    const ws = workspace(4, 4);
    const warnings = applyOps(ws, [
      { op: "pixels", points: [[0, 0]], color: 0 },
      {
        op: "grid",
        at: [0, 1],
        rows: ["xxxx", "xxxxx", "x...", "x..."],
        legend: { x: 0 },
      },
    ]);
    expect(warnings).toEqual([
      "op 1: grid rows differ in length: row 0 is 4, row 1 is 5",
      "op 1: grid paints outside the 4x4 canvas from at [0, 1] in row 1 (length 5), 3 (length 4); those cells were skipped",
    ]);
    // 경고만 하고 캔버스 안 칸은 칠한다.
    expect(pixel(ws, 3, 2)).toEqual(RED);
    expect(
      applyOps(ws, [{ op: "grid", rows: ["x.", ".x"], legend: { x: 1 } }]),
    ).toEqual([]);
  });

  it("draws iso tiles and boxes", () => {
    const ws = workspace(16, 16);
    applyOps(ws, [
      { op: "isoTile", at: [0, 0], size: 8, color: 0, filled: true },
      {
        op: "isoBox",
        at: [8, 4],
        size: [8, 4],
        depth: 3,
        top: 1,
        left: "#00ff00",
        right: "#ffff00",
        outline: "#000000",
      },
    ]);
    expect(pixel(ws, 3, 0)).toEqual(RED);
    expect(pixel(ws, 0, 0)?.a ?? 0).toBe(0);
    // 상자 위 면 가운데, 왼쪽·오른쪽 옆면 안쪽, 외곽선.
    expect(pixel(ws, 11, 6)).toEqual(BLUE);
    expect(pixel(ws, 10, 8)).toEqual({ r: 0, g: 255, b: 0, a: 255 });
    expect(pixel(ws, 13, 8)).toEqual({ r: 255, g: 255, b: 0, a: 255 });
    expect(pixel(ws, 11, 4)).toEqual({ r: 0, g: 0, b: 0, a: 255 });
    expect(() =>
      applyOps(ws, [{ op: "isoTile", at: [0, 0], size: 1, color: 0 }]),
    ).toThrow(/size must be/);
  });

  it("builds layers and frames, copies and shifts cels", () => {
    const ws = workspace(4, 1);
    applyOps(ws, [
      { op: "pixels", points: [[0, 0]], color: 0 },
      { op: "addFrame", duration: 50 },
      { op: "copyCel", from: { frame: 0 } },
      { op: "shift", dx: 1, dy: 0 },
      { op: "addLayer", name: "top" },
      { op: "pixels", layer: "top", frame: 0, points: [[3, 0]], color: 1 },
      { op: "setDuration", frame: "all", duration: 80 },
    ]);
    const { document } = ws;
    expect(document.layers.map((l) => l.name)).toEqual(["Layer 1", "top"]);
    expect(document.frames.map((f) => f.duration)).toEqual([80, 80]);
    expect(pixel(ws, 1, 0, 0, 1)).toEqual(RED);
    expect(pixel(ws, 0, 0, 0, 1)?.a).toBe(0);
    expect(pixel(ws, 3, 0, 1, 0)).toEqual(BLUE);
  });

  it("sets layer opacity within 0 to 255", () => {
    const ws = workspace();
    applyOps(ws, [{ op: "setLayerOpacity", layer: 0, opacity: 128 }]);
    expect(ws.document.layers[0].opacity).toBe(128);
    expect(() =>
      applyOps(ws, [{ op: "setLayerOpacity", opacity: 256 }]),
    ).toThrow(OpError);
  });

  it("each op is one undo step", () => {
    const ws = workspace();
    applyOps(ws, [
      { op: "rect", from: [0, 0], to: [3, 3], color: 0, filled: true },
      { op: "line", from: [0, 5], to: [5, 5], color: 1 },
    ]);
    ws.document.undo();
    expect(pixel(ws, 0, 5)?.a ?? 0).toBe(0);
    expect(pixel(ws, 1, 1)).toEqual(RED);
  });

  it("reports which op failed and why", () => {
    const ws = workspace();
    const run = (ops: unknown[]) => () => applyOps(ws, ops);
    expect(
      run([{ op: "line", from: [0, 0], to: [1, 1], color: 0 }, { op: "nope" }]),
    ).toThrow(/op 1: unknown op/);
    expect(run([{ op: "pixels", points: [[0, 0]], color: 9 }])).toThrow(
      OpError,
    );
    expect(run([{ op: "pixels", points: [[0, 0]], color: "red" }])).toThrow(
      /bad color/,
    );
    expect(run([{ op: "select", layer: "missing" }])).toThrow(/no layer named/);
    expect(run([{ op: "grid", rows: ["z"], legend: {} }])).toThrow(
      /not in the legend/,
    );
    expect(run([{ op: "deleteLayer" }])).toThrow(/only layer/);
  });
});
