import { describe, expect, it } from "vitest";
import {
  DEFAULT_SETTINGS,
  defaultSettings,
  parseSettings,
  serializeSettings,
} from "./settings";

describe("settings", () => {
  it("defaults right-click to erase", () => {
    expect(DEFAULT_SETTINGS.rightClick).toBe("erase");
  });

  it("reads known values and reports the rest", () => {
    expect(parseSettings({ rightClick: "pan" })).toEqual({
      settings: { ...defaultSettings(), rightClick: "pan" },
      problems: [],
    });
    const { settings, problems } = parseSettings({
      rightClick: "jump",
      extra: 1,
    });
    expect(settings).toEqual(DEFAULT_SETTINGS);
    expect(problems).toHaveLength(2);
    expect(parseSettings([]).problems).toHaveLength(1);
  });

  it("reads tool settings one by one, keeping defaults for bad values", () => {
    const { settings, problems } = parseSettings({
      tools: {
        shapeFilled: true,
        fill: { tolerance: 300, diagonal: true },
        wand: { contiguous: "yes" },
        textStyle: { font: "serif", size: 20 },
        brush: { size: 100, shape: "square" },
        eraserBrush: 3,
        ink: { mode: "glow" },
        eyedropper: { pickTransparent: true },
        unknown: 1,
      },
    });
    expect(settings.tools.shapeFilled).toBe(true);
    // 빠진 항목은 기본값, 범위 밖 허용 오차는 최대값.
    expect(settings.tools.fill).toEqual({
      contiguous: true,
      tolerance: 255,
      diagonal: true,
      sample: "layer",
    });
    expect(settings.tools.wand.contiguous).toBe(true);
    expect(settings.tools.ink).toEqual({ mode: "simple", opacity: 255 });
    expect(settings.tools.eyedropper).toEqual({
      sample: "merged",
      pickTransparent: true,
    });
    expect(settings.tools.textStyle).toEqual({ font: "serif", size: 20 });
    // 범위 밖 크기는 최대값으로 맞춰 읽는다.
    expect(settings.tools.brush).toEqual({ size: 64, shape: "square" });
    expect(settings.tools.eraserBrush).toEqual({ size: 1, shape: "circle" });
    expect(problems).toEqual([
      "invalid tool setting: wand",
      "invalid tool setting: eraserBrush",
      "invalid tool setting: ink",
      "unknown tool setting: unknown",
    ]);
  });

  it("does not share default objects between instances", () => {
    const a = defaultSettings();
    a.tools.shapeFilled = true;
    expect(defaultSettings().tools.shapeFilled).toBe(false);
  });

  it("round-trips through JSON", () => {
    const original = defaultSettings();
    original.rightClick = "background";
    original.tools.text = "hello";
    const text = serializeSettings(original);
    expect(parseSettings(JSON.parse(text))).toEqual({
      settings: original,
      problems: [],
    });
  });
});
