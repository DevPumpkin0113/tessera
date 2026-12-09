import { describe, expect, it } from "vitest";
import { rgba, TRANSPARENT } from "./color";
import { applyInk } from "./ink";

const RED = rgba(255, 0, 0);
const BLUE = rgba(0, 0, 255);

describe("applyInk", () => {
  it("replaces the pixel with simple ink", () => {
    expect(applyInk(BLUE, RED, { mode: "simple", opacity: 255 })).toEqual(RED);
    expect(applyInk(BLUE, RED, { mode: "simple", opacity: 128 })).toEqual(
      rgba(255, 0, 0, 128),
    );
  });

  it("composites over the pixel with blend ink", () => {
    expect(applyInk(BLUE, RED, { mode: "blend", opacity: 255 })).toEqual(RED);
    expect(applyInk(BLUE, RED, { mode: "blend", opacity: 128 })).toEqual(
      rgba(128, 0, 127, 255),
    );
    expect(applyInk(TRANSPARENT, RED, { mode: "blend", opacity: 128 })).toEqual(
      rgba(255, 0, 0, 128),
    );
  });

  it("keeps alpha and skips transparent pixels with lock alpha", () => {
    const ink = { mode: "lockAlpha", opacity: 255 } as const;
    expect(applyInk(rgba(0, 0, 255, 100), RED, ink)).toEqual(
      rgba(255, 0, 0, 100),
    );
    expect(applyInk(TRANSPARENT, RED, ink)).toBeNull();
  });
});
