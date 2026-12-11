/** 파일 패널의 이름 바꾸기·새로 만들기에 쓰는 경로 계산. 파일 시스템은 건드리지 않는다. */

/** Windows 파일 이름에 쓸 수 없는 글자(제어 문자 포함). */
// eslint-disable-next-line no-control-regex
const INVALID_NAME = /[<>:"/\\|?*\u0000-\u001f]/;
/** Windows가 장치 이름으로 잡아 두어 파일 이름으로 쓸 수 없는 이름(확장자 앞부분 기준). */
const RESERVED_NAME = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;

export type NameProblem = "empty" | "invalid";

/** 새 이름으로 쓸 수 없으면 그 까닭, 쓸 수 있으면 `null`. 앞뒤 공백은 부른 쪽이 먼저 걷어 낸다. */
export function entryNameProblem(name: string): NameProblem | null {
  if (name === "") return "empty";
  if (
    INVALID_NAME.test(name) ||
    RESERVED_NAME.test(name) ||
    name === "." ||
    name === ".." ||
    // Windows는 끝의 점과 공백을 지워 버려 다른 이름이 된다.
    /[. ]$/.test(name)
  ) {
    return "invalid";
  }
  return null;
}

/** 대소문자와 구분자가 달라도 같은 Windows 경로로 본다. */
export function samePathKey(path: string): string {
  const slashes = path.replaceAll("\\", "/");
  return /^[a-z]:/i.test(slashes) ? slashes.toLowerCase() : slashes;
}

/** 경로가 쓰는 구분자. 섞여 있으면 Windows 구분자를 쓴다. */
function separatorOf(path: string): string {
  return path.includes("\\") || !path.includes("/") ? "\\" : "/";
}

/** 폴더 안 항목의 경로. */
export function childPath(folder: string, name: string): string {
  const separator = separatorOf(folder);
  return folder.endsWith(separator)
    ? `${folder}${name}`
    : `${folder}${separator}${name}`;
}

/** 같은 폴더 안에서 이름만 바꾼 경로. */
export function siblingPath(path: string, name: string): string {
  const cut = Math.max(path.lastIndexOf("\\"), path.lastIndexOf("/"));
  return cut < 0 ? name : `${path.slice(0, cut + 1)}${name}`;
}

/**
 * `from`이 `to`로 옮겨졌을 때 `path`의 새 경로. `path`가 `from`이거나 그 안에 있지 않으면 `null`.
 */
export function movedPath(
  path: string,
  from: string,
  to: string,
): string | null {
  const key = samePathKey(path);
  const fromKey = samePathKey(from);
  if (key === fromKey) return to;
  if (!key.startsWith(`${fromKey}/`)) return null;
  return `${to}${path.slice(from.length)}`;
}

/** 확장자를 빼고 이름 바꾸기 입력란에서 먼저 골라 둘 부분의 길이. */
export function baseNameLength(name: string, isDir: boolean): number {
  const dot = name.lastIndexOf(".");
  return isDir || dot <= 0 ? name.length : dot;
}

/**
 * 파일 목록을 `keepFile`로 거른다. 폴더는 남은 파일이 안에 있거나, 파일이 하나도 없으면
 * (갓 만든 빈 폴더) 남긴다. 걸러진 파일만 든 폴더는 뺀다.
 */
export function filterEntries<
  T extends {
    readonly relative: string;
    readonly path: string;
    readonly isDir: boolean;
  },
>(entries: readonly T[], keepFile: (path: string) => boolean): T[] {
  const withFiles = new Set<string>();
  const withKept = new Set<string>();
  for (const entry of entries) {
    if (entry.isDir) continue;
    const kept = keepFile(entry.path);
    const parts = entry.relative.split("/");
    for (let i = 1; i < parts.length; i++) {
      const folder = parts.slice(0, i).join("/");
      withFiles.add(folder);
      if (kept) withKept.add(folder);
    }
  }
  return entries.filter((entry) =>
    entry.isDir
      ? withKept.has(entry.relative) || !withFiles.has(entry.relative)
      : keepFile(entry.path),
  );
}
