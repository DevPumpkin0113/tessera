/** 보정하지 않은(straight) 알파를 가진 8비트 RGBA 색. */
export interface Rgba {
  readonly r: number;
  readonly g: number;
  readonly b: number;
  readonly a: number;
}

export const TRANSPARENT: Rgba = { r: 0, g: 0, b: 0, a: 0 };
export const BLACK: Rgba = { r: 0, g: 0, b: 0, a: 255 };
export const WHITE: Rgba = { r: 255, g: 255, b: 255, a: 255 };

export function rgba(r: number, g: number, b: number, a = 255): Rgba {
  return { r, g, b, a };
}

/** `0xRRGGBB` 값으로 불투명한 색을 만든다. */
export function fromRgbHex(hex: number): Rgba {
  return rgba((hex >> 16) & 0xff, (hex >> 8) & 0xff, hex & 0xff);
}

export function colorsEqual(a: Rgba, b: Rgba): boolean {
  return a.r === b.r && a.g === b.g && a.b === b.b && a.a === b.a;
}

/** 실행 취소 기록에 담기 좋게 32비트 정수 하나로 묶는다. */
export function packColor(color: Rgba): number {
  return ((color.r << 24) | (color.g << 16) | (color.b << 8) | color.a) >>> 0;
}

export function unpackColor(packed: number): Rgba {
  return rgba(
    (packed >>> 24) & 0xff,
    (packed >>> 16) & 0xff,
    (packed >>> 8) & 0xff,
    packed & 0xff,
  );
}

/** `#RRGGBB` 또는 알파가 255가 아니면 `#RRGGBBAA`. */
export function toHex(color: Rgba): string {
  const part = (value: number) => value.toString(16).padStart(2, "0");
  const base = `#${part(color.r)}${part(color.g)}${part(color.b)}`;
  return color.a === 255 ? base : base + part(color.a);
}

/** `RGB`, `RRGGBB`, `RRGGBBAA`(앞의 `#`은 선택)를 읽는다. 형식이 틀리면 `null`. */
export function parseHex(text: string): Rgba | null {
  const hex = text.trim().replace(/^#/, "");
  if (!/^[0-9a-f]+$/i.test(hex)) {
    return null;
  }
  const expanded =
    hex.length === 3
      ? hex
          .split("")
          .map((digit) => digit + digit)
          .join("")
      : hex;
  if (expanded.length !== 6 && expanded.length !== 8) {
    return null;
  }
  const channel = (index: number) =>
    parseInt(expanded.slice(index * 2, index * 2 + 2), 16);
  return rgba(
    channel(0),
    channel(1),
    channel(2),
    expanded.length === 8 ? channel(3) : 255,
  );
}

/** 색 선택기에서 쓰는 HSV. `h`는 0~360, `s`·`v`는 0~1. */
export interface Hsv {
  readonly h: number;
  readonly s: number;
  readonly v: number;
}

export function rgbToHsv(color: Rgba): Hsv {
  const r = color.r / 255;
  const g = color.g / 255;
  const b = color.b / 255;
  const max = Math.max(r, g, b);
  const delta = max - Math.min(r, g, b);
  let h = 0;
  if (delta > 0) {
    if (max === r) h = ((g - b) / delta) % 6;
    else if (max === g) h = (b - r) / delta + 2;
    else h = (r - g) / delta + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return { h, s: max === 0 ? 0 : delta / max, v: max };
}

export function hsvToRgb({ h, s, v }: Hsv, a = 255): Rgba {
  const chroma = v * s;
  const sector = (((h % 360) + 360) % 360) / 60;
  const x = chroma * (1 - Math.abs((sector % 2) - 1));
  const [r, g, b] =
    sector < 1
      ? [chroma, x, 0]
      : sector < 2
        ? [x, chroma, 0]
        : sector < 3
          ? [0, chroma, x]
          : sector < 4
            ? [0, x, chroma]
            : sector < 5
              ? [x, 0, chroma]
              : [chroma, 0, x];
  const m = v - chroma;
  const channel = (value: number) => Math.round((value + m) * 255);
  return rgba(channel(r), channel(g), channel(b), a);
}
