import { expect, it } from "vitest";
import { unionRect } from "./geometry";

it("union covers both rects", () => {
  const a = { x: 1, y: 1, width: 2, height: 2 };
  const b = { x: 4, y: 0, width: 1, height: 1 };
  expect(unionRect(a, b)).toEqual({ x: 1, y: 0, width: 4, height: 3 });
});
