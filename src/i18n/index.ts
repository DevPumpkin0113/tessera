/**
 * 화면 문구. 코드는 키로 `t()`를 부르고, 문구는 언어별 사전(`en.ts`, `ko.ts`)에만 둔다.
 * 새 언어는 사전 파일을 만들고 `DICTIONARIES`와 `LANGUAGES`에 더한다.
 */

import { en } from "./en";
import { ko } from "./ko";

export type MessageKey = keyof typeof en;
export type Messages = Record<MessageKey, string>;

export const LOCALES = ["en", "ko"] as const;
export type Locale = (typeof LOCALES)[number];

/** 설정에서 고르는 언어. `system`은 운영체제 언어를 따른다. */
export const LANGUAGES = ["system", ...LOCALES] as const;
export type Language = (typeof LANGUAGES)[number];

/** 언어 이름은 어느 언어에서든 그 언어로 적는다. */
export const LOCALE_NAMES: Record<Locale, string> = {
  en: "English",
  ko: "한국어",
};

const DICTIONARIES: Record<Locale, Messages> = { en, ko };

let current: Locale = "en";

export function getLocale(): Locale {
  return current;
}

export function setLocale(locale: Locale): void {
  current = locale;
}

/** 운영체제(웹 화면) 언어에 맞는 사전. 없으면 영어. */
export function systemLocale(): Locale {
  const tag = (globalThis.navigator?.language ?? "en").toLowerCase();
  return LOCALES.find((locale) => tag.startsWith(locale)) ?? "en";
}

export function resolveLanguage(language: Language): Locale {
  return language === "system" ? systemLocale() : language;
}

/** 지금 언어의 문구. `{이름}`은 `params`의 값으로 바꾼다. */
export function t(
  key: MessageKey,
  params?: Readonly<Record<string, string | number>>,
): string {
  const text = DICTIONARIES[current][key];
  if (!params) return text;
  return text.replace(/\{(\w+)\}/g, (match, name: string) =>
    Object.hasOwn(params, name) ? String(params[name]) : match,
  );
}
