import { describe, expect, it } from "vitest";
import {
  actualSizeView,
  fittedView,
  fitZoom,
  frameAt,
  imageOrigin,
  zoomViewAt,
} from "./previewView";

describe("preview view", () => {
  it("fits the largest zoom level that keeps the whole image inside", () => {
    expect(fitZoom(32, 32, 360, 300)).toBe(8);
    expect(fitZoom(512, 384, 300, 300)).toBe(0.5);
    expect(fitZoom(4000, 4000, 100, 100)).toBe(0.125);
  });

  it("shows the actual size centered", () => {
    const view = actualSizeView();
    expect(view.zoom).toBe(1);
    expect(imageOrigin(view, 32, 32, 300, 300)).toEqual({ x: 134, y: 134 });
  });

  it("centers a fitted image", () => {
    const view = fittedView(32, 32, 300, 300);
    expect(imageOrigin(view, 32, 32, 300, 300)).toEqual({ x: 22, y: 22 });
  });

  it("keeps the point under the mouse while zooming", () => {
    const view = { zoom: 4, panX: 0, panY: 0, fit: true };
    const zoomed = zoomViewAt(view, 1, 40, -20);
    expect(zoomed).toEqual({ zoom: 5, panX: -10, panY: 5, fit: false });
    // 창 가운데에서 40 떨어진 그림 자리는 (40 - 0) / 4 = 10픽셀이었고, 확대 뒤에도 같은 자리에 있다.
    expect((40 - zoomed.panX) / zoomed.zoom).toBe(10);
  });

  it("loops frames by their durations", () => {
    const durations = [100, 50, 200];
    expect(frameAt(durations, 0)).toBe(0);
    expect(frameAt(durations, 120)).toBe(1);
    expect(frameAt(durations, 150)).toBe(2);
    expect(frameAt(durations, 350 + 10)).toBe(0);
  });
});
