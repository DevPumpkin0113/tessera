import { describe, expect, it } from "vitest";
import {
  baseNameLength,
  childPath,
  entryNameProblem,
  filterEntries,
  movedPath,
  samePathKey,
  siblingPath,
} from "./projectFiles";

describe("project file names", () => {
  it("rejects names Windows cannot keep", () => {
    expect(entryNameProblem("")).toBe("empty");
    for (const name of [
      "a/b",
      "a\\b",
      "a:b",
      "what?",
      "con",
      "NUL.png",
      "a.",
      "a ",
      "..",
    ]) {
      expect(entryNameProblem(name)).toBe("invalid");
    }
    expect(entryNameProblem("hero idle.aseprite")).toBeNull();
    expect(entryNameProblem(".hidden")).toBeNull();
  });

  it("builds paths with the folder's separator", () => {
    expect(childPath("C:\\art", "a.png")).toBe("C:\\art\\a.png");
    expect(childPath("C:\\", "a.png")).toBe("C:\\a.png");
    expect(childPath("/home/me", "a.png")).toBe("/home/me/a.png");
    expect(siblingPath("C:\\art\\a.png", "b.png")).toBe("C:\\art\\b.png");
  });

  it("moves paths inside a renamed folder", () => {
    expect(movedPath("C:\\art\\x\\a.png", "c:/ART/x", "C:\\art\\y")).toBe(
      "C:\\art\\y\\a.png",
    );
    expect(
      movedPath("C:\\art\\x.png", "C:\\art\\x.png", "C:\\art\\z.png"),
    ).toBe("C:\\art\\z.png");
    // 이름 앞부분만 같은 형제는 옮기지 않는다.
    expect(
      movedPath("C:\\art\\xy\\a.png", "C:\\art\\x", "C:\\art\\y"),
    ).toBeNull();
    expect(samePathKey("C:\\A\\b")).toBe("c:/a/b");
  });

  it("selects the name before the extension", () => {
    expect(baseNameLength("hero.aseprite", false)).toBe(4);
    expect(baseNameLength("sprites.v2", true)).toBe(10);
    expect(baseNameLength(".hidden", false)).toBe(7);
  });
});

describe("filterEntries", () => {
  const entry = (relative: string, isDir = false) => ({
    relative,
    path: `/p/${relative}`,
    isDir,
  });
  it("keeps matching files and the folders that hold them", () => {
    const entries = [
      entry("art", true),
      entry("art/a.aseprite"),
      entry("art/b.png"),
      entry("empty", true),
      entry("refs", true),
      entry("refs/deep", true),
      entry("refs/deep/c.png"),
      entry("top.png"),
      entry("top.ase"),
    ];
    const kept = filterEntries(entries, (path) =>
      /\.(aseprite|ase)$/.test(path),
    );
    expect(kept.map((e) => e.relative)).toEqual([
      "art",
      "art/a.aseprite",
      "empty",
      "top.ase",
    ]);
  });
});
