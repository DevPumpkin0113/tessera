import { colorsEqual, fromRgbHex, type Rgba } from "../core";

/** 팔레트에 둘 수 있는 최대 색 수. */
export const MAX_PALETTE_COLORS = 256;

export type PaletteAddResult =
  | { kind: "added"; index: number }
  | { kind: "exists"; index: number }
  | { kind: "full" };

/** 새 문서의 기본 팔레트(16색). */
export const DEFAULT_PALETTE: readonly Rgba[] = [
  0x000000, 0x1d2b53, 0x7e2553, 0x008751, 0xab5236, 0x5f574f, 0xc2c3c7,
  0xfff1e8, 0xff004d, 0xffa300, 0xffec27, 0x00e436, 0x29adff, 0x83769c,
  0xff77a8, 0xffccaa,
].map(fromRgbHex);

/**
 * 편집 가능한 팔레트. 선택한 칸(`selected`)을 기준으로 바꾸기·지우기를 한다.
 * .aseprite 파일에 함께 저장한다(PNG에는 저장하지 않는다).
 */
export class Palette {
  colors: Rgba[];
  selected: number | null = null;

  constructor(colors: readonly Rgba[] = DEFAULT_PALETTE) {
    this.colors = [...colors];
  }

  /** 파일에서 읽은 팔레트로 통째로 바꾼다. 최대 색 수를 넘는 뒤쪽 색은 버린다. */
  replaceAll(colors: readonly Rgba[]): void {
    this.colors = colors.slice(0, MAX_PALETTE_COLORS);
    this.selected = null;
  }

  select(index: number | null): void {
    this.selected =
      index !== null && index >= 0 && index < this.colors.length ? index : null;
  }

  /** 색을 끝에 넣고 그 칸을 고른다. 이미 있으면 넣지 않고 그 칸을 고르기만 한다. */
  add(color: Rgba): PaletteAddResult {
    const existing = this.colors.findIndex((c) => colorsEqual(c, color));
    if (existing >= 0) {
      this.selected = existing;
      return { kind: "exists", index: existing };
    }
    if (this.colors.length >= MAX_PALETTE_COLORS) {
      return { kind: "full" };
    }
    this.colors.push(color);
    this.selected = this.colors.length - 1;
    return { kind: "added", index: this.selected };
  }

  /** 고른 칸을 지운다. 다음 칸(없으면 앞 칸)을 고른다. */
  removeSelected(): void {
    const index = this.selected;
    if (index === null) {
      return;
    }
    this.colors.splice(index, 1);
    this.select(Math.min(index, this.colors.length - 1));
  }

  replaceSelected(color: Rgba): void {
    if (this.selected !== null) {
      this.colors[this.selected] = color;
    }
  }
}
