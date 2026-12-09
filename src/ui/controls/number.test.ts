import { describe, expect, it } from "vitest";
import { fitNumber, parseNumberInput } from "./number";

describe("parseNumberInput", () => {
  it("범위 안으로 넣고 반올림한다", () => {
    const limits = { min: 0, max: 255 };
    expect(parseNumberInput(" 12.6 ", limits)).toBe(13);
    expect(parseNumberInput("300", limits)).toBe(255);
    expect(parseNumberInput("-4", limits)).toBe(0);
  });

  it("수가 아니거나 비었으면 null", () => {
    expect(parseNumberInput("", {})).toBeNull();
    expect(parseNumberInput("  ", {})).toBeNull();
    expect(parseNumberInput("abc", {})).toBeNull();
  });

  it("범위가 없으면 자르지 않고, 소수 입력은 그대로 둔다", () => {
    expect(fitNumber(-720, {})).toBe(-720);
    expect(fitNumber(1.5, { integer: false })).toBe(1.5);
  });
});
