import { describe, expect, it } from "vitest";
import { TouchGesture } from "./touch";

describe("TouchGesture", () => {
  it("ignores a single finger", () => {
    const gesture = new TouchGesture();
    gesture.down(1, { x: 0, y: 0 });
    expect(gesture.move(1, { x: 50, y: 0 })).toBeNull();
  });

  it("pans by the movement of the two-finger midpoint", () => {
    const gesture = new TouchGesture();
    gesture.down(1, { x: 0, y: 0 });
    gesture.down(2, { x: 100, y: 0 });
    gesture.move(1, { x: 20, y: 10 });
    const change = gesture.move(2, { x: 120, y: 10 });
    expect(change).toMatchObject({ dx: 10, dy: 5, zoomSteps: 0 });
  });

  it("zooms one step per spread ratio and restarts from there", () => {
    const gesture = new TouchGesture();
    gesture.down(1, { x: 0, y: 0 });
    gesture.down(2, { x: 100, y: 0 });
    expect(gesture.move(2, { x: 120, y: 0 })?.zoomSteps).toBe(0);
    expect(gesture.move(2, { x: 130, y: 0 })?.zoomSteps).toBe(1);
    // 새 기준(130)에서 다시 1.25배가 될 때까지는 그대로다.
    expect(gesture.move(2, { x: 150, y: 0 })?.zoomSteps).toBe(0);
    expect(gesture.move(2, { x: 60, y: 0 })?.zoomSteps).toBe(-3);
  });

  it("stops when a finger lifts", () => {
    const gesture = new TouchGesture();
    gesture.down(1, { x: 0, y: 0 });
    gesture.down(2, { x: 100, y: 0 });
    gesture.up(2);
    expect(gesture.active).toBe(false);
    expect(gesture.move(1, { x: 10, y: 0 })).toBeNull();
  });
});
