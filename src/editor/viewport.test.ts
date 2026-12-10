import { describe, expect, it } from "vitest";
import { Viewport, type ViewArea } from "./viewport";

const area = (scale = 1): ViewArea => ({ width: 400, height: 300, scale });

describe("Viewport", () => {
  it("centers the canvas on device pixels", () => {
    const layout = new Viewport(8).layout(area(1.5), 32, 32);
    // 영역 중심 (300, 225) 장치 픽셀에서 캔버스 폭의 절반(128)을 뺀다.
    expect([layout.originX, layout.originY]).toEqual([172, 97]);
  });

  it("maps a point back to the pixel under it at fractional scale", () => {
    const layout = new Viewport(6).layout(area(1.25), 32, 32);
    // 픽셀 (5, 7)의 왼쪽 위 모서리에서 조금 안쪽.
    const x = (layout.originX + 5 * 6 + 0.1) / 1.25;
    const y = (layout.originY + 7 * 6 + 0.1) / 1.25;
    expect(layout.pixelAt({ x, y })).toEqual({ x: 5, y: 7 });
  });

  it("keeps the anchor pixel in place when stepping zoom", () => {
    const viewport = new Viewport(4);
    const before = viewport.layout(area(), 32, 32);
    const anchor = { x: 150, y: 120 };
    const pixelBefore = before.pixelAt(anchor);
    viewport.stepZoom(2, anchor, before);
    const after = viewport.layout(area(), 32, 32);
    expect(after.zoom).toBe(6);
    expect(after.pixelAt(anchor)).toEqual(pixelBefore);
  });

  it("keeps the anchor pixel in place when setting zoom", () => {
    const viewport = new Viewport(4);
    const before = viewport.layout(area(), 32, 32);
    const anchor = before.center();
    const pixelBefore = before.pixelAt(anchor);
    viewport.setZoom(16, anchor, before);
    const after = viewport.layout(area(), 32, 32);
    expect(after.zoom).toBe(16);
    expect(after.pixelAt(anchor)).toEqual(pixelBefore);
  });

  it("clips visible pixels to the area", () => {
    const visible = new Viewport(64).layout(area(), 32, 32).visiblePixels();
    expect(visible).not.toBeNull();
    expect(visible!.width).toBeLessThan(32);
    expect(visible!.height).toBeLessThan(32);
  });

  it("fits the largest zoom that fits and resets pan", () => {
    const viewport = new Viewport(64);
    viewport.panBy(10, 10, 1);
    viewport.fit(area(), 32, 32);
    // 300 / 32 = 9.4 이므로 단계 중 8이 가장 크다.
    expect(viewport.zoom).toBe(8);
    const fitted = viewport.layout(area(), 32, 32);
    expect([fitted.originX, fitted.originY]).toEqual([200 - 128, 150 - 128]);
  });

  it("zooms out below 1x so a large canvas fits", () => {
    const viewport = new Viewport(1);
    viewport.fit(area(), 1000, 400);
    // 400 / 1000 = 0.4 이므로 축소 단계 중 0.25가 가장 크다.
    expect(viewport.zoom).toBe(0.25);
    const layout = viewport.layout(area(), 1000, 400);
    expect(layout.pixelAt({ x: 200, y: 150 })).toEqual({ x: 500, y: 200 });
    viewport.stepZoom(-1, layout.center(), layout);
    expect(viewport.zoom).toBe(0.125);
  });

  it("leaves room for a bar at the bottom when fitting", () => {
    const viewport = new Viewport(64);
    viewport.fit(area(), 32, 32, 60);
    // 남는 높이 240 / 32 = 7.5 이므로 6으로 내려가고, 남은 영역(0~240) 가운데에 놓인다.
    expect(viewport.zoom).toBe(6);
    const fitted = viewport.layout(area(), 32, 32);
    expect(fitted.originY).toBe(120 - 96);
  });
});
