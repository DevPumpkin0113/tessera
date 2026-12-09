import { afterEach, describe, expect, it } from "vitest";
import { en } from "./en";
import { type MessageKey, setLocale, t } from "./index";
import { ko } from "./ko";

const placeholders = (text: string) =>
  [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();

describe("i18n", () => {
  afterEach(() => setLocale("en"));

  it("uses the same placeholders in every language", () => {
    for (const key of Object.keys(en) as MessageKey[]) {
      expect(placeholders(ko[key]), key).toEqual(placeholders(en[key]));
    }
  });

  it("fills placeholders and switches language", () => {
    expect(t("frame.number", { number: 3 })).toBe("Frame 3");
    setLocale("ko");
    expect(t("frame.number", { number: 3 })).toBe("프레임 3");
  });
});
