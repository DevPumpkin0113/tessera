/**
 * 화면에서 바꾸고 앱이 저장하는 사용자 설정(`settings.json`, 단축키 파일과 같은 폴더).
 * 단축키는 사람이 직접 고치는 `keymap.json`에 따로 둔다.
 */

/** 그리는 도구에서 오른쪽 버튼이 하는 일. */
export const RIGHT_CLICK_MODES = ["erase", "background", "pan"] as const;
export type RightClickMode = (typeof RIGHT_CLICK_MODES)[number];

export const RIGHT_CLICK_LABELS: Record<RightClickMode, string> = {
  erase: "Erase",
  background: "Background color",
  pan: "Scroll",
};

export interface AppSettings {
  rightClick: RightClickMode;
}

export const DEFAULT_SETTINGS: AppSettings = { rightClick: "erase" };

/** 파일 내용을 읽는다. 모르는 값은 기본값으로 두고 문제 목록에 적는다. */
export function parseSettings(value: unknown): {
  settings: AppSettings;
  problems: string[];
} {
  const settings = { ...DEFAULT_SETTINGS };
  const problems: string[] = [];
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return { settings, problems: ["settings must be a JSON object"] };
  }
  for (const [key, entry] of Object.entries(value)) {
    if (key === "rightClick") {
      if (RIGHT_CLICK_MODES.includes(entry as RightClickMode)) {
        settings.rightClick = entry as RightClickMode;
      } else {
        problems.push(
          `rightClick must be one of ${RIGHT_CLICK_MODES.join(", ")}`,
        );
      }
    } else {
      problems.push(`unknown setting: ${key}`);
    }
  }
  return { settings, problems };
}

export function serializeSettings(settings: AppSettings): string {
  return `${JSON.stringify(settings, null, 2)}\n`;
}
