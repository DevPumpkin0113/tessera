import { describe, expect, it } from "vitest";
import {
  fromRgbHex,
  packColor,
  parseHex,
  rgba,
  toHex,
  unpackColor,
} from "./color";

describe("color", () => {
  it("reads rgb hex", () => {
    expect(fromRgbHex(0x123456)).toEqual(rgba(0x12, 0x34, 0x56));
  });

  it("packs and unpacks every channel", () => {
    const color = rgba(1, 128, 254, 77);
    expect(unpackColor(packColor(color))).toEqual(color);
    expect(packColor(rgba(255, 255, 255, 255))).toBe(0xffffffff);
  });

  it("formats and parses hex with optional alpha", () => {
    expect(toHex(rgba(255, 0, 16))).toBe("#ff0010");
    expect(toHex(rgba(255, 0, 16, 128))).toBe("#ff001080");
    expect(parseHex("#ff0010")).toEqual(rgba(255, 0, 16));
    expect(parseHex("ff001080")).toEqual(rgba(255, 0, 16, 128));
    expect(parseHex("#abc")).toEqual(rgba(0xaa, 0xbb, 0xcc));
    expect(parseHex("#12345")).toBeNull();
    expect(parseHex("zzzzzz")).toBeNull();
  });
});
