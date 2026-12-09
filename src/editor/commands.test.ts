import { afterEach, describe, expect, it } from "vitest";
import { setLocale } from "../i18n";
import { type CommandId, commandLabel, COMMANDS } from "./commands";

describe("commandLabel", () => {
  afterEach(() => setLocale("en"));

  it("has a label for every command in every language", () => {
    for (const locale of ["en", "ko"] as const) {
      setLocale(locale);
      for (const id of Object.keys(COMMANDS) as CommandId[]) {
        expect(commandLabel(id), `${locale} ${id}`).toBeTruthy();
      }
    }
  });

  it("builds labels for generated commands", () => {
    expect(commandLabel("view.zoom4")).toBe("Zoom 400%");
    expect(commandLabel("rightClick.pan")).toBe("Right-click: Scroll");
    expect(commandLabel("language.ko")).toBe("한국어");
    setLocale("ko");
    expect(commandLabel("tool.pencil")).toBe("연필");
  });
});
