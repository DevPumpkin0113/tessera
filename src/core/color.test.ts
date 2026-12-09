import { describe, expect, it } from "vitest";
import {
  hsvToRgb,
  rgbToHsv,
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

describe("hsv", () => {
  it("round-trips through rgb", () => {
    for (const color of [
      rgba(255, 0, 0),
      rgba(18, 52, 86),
      rgba(200, 200, 200),
      rgba(0, 0, 0),
    ]) {
      expect(hsvToRgb(rgbToHsv(color))).toEqual(color);
    }
  });

  it("reads primary hues", () => {
    expect(rgbToHsv(rgba(0, 255, 0)).h).toBe(120);
    expect(rgbToHsv(rgba(0, 0, 255)).h).toBe(240);
    expect(hsvToRgb({ h: 60, s: 1, v: 1 }, 10)).toEqual(rgba(255, 255, 0, 10));
  });
});
