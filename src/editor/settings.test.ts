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
        fillContiguous: "yes",
        textStyle: { font: "serif", size: 20 },
        brush: 3,
      },
    });
    expect(settings.tools.shapeFilled).toBe(true);
    expect(settings.tools.fillContiguous).toBe(true);
    expect(settings.tools.textStyle).toEqual({ font: "serif", size: 20 });
    expect(problems).toEqual([
      "invalid tool setting: fillContiguous",
      "unknown tool setting: brush",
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
