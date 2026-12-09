import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, parseSettings, serializeSettings } from "./settings";

describe("settings", () => {
  it("defaults right-click to erase", () => {
    expect(DEFAULT_SETTINGS.rightClick).toBe("erase");
  });

  it("reads known values and reports the rest", () => {
    expect(parseSettings({ rightClick: "pan" })).toEqual({
      settings: { rightClick: "pan" },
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

  it("round-trips through JSON", () => {
    const text = serializeSettings({ rightClick: "background" });
    expect(parseSettings(JSON.parse(text)).settings).toEqual({
      rightClick: "background",
    });
  });
});
