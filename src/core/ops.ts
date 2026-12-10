/**
 * 편집 명령 집합. 에이전트용 CLI(`src/cli/`)가 JSON으로 받아 실행한다.
 * 나중에 MCP나 화면 안 스크립트도 같은 명령을 쓰게 하려고 화면·플랫폼과 무관하게 core에 둔다.
 *
 * - 좌표는 캔버스 픽셀, 레이어·프레임 번호는 0부터다. 레이어는 아래가 0이고 이름으로도 가리킬 수 있다.
 * - 그리기 명령은 `layer`·`frame`을 주면 그 칸으로 옮겨 그리고, 이후 명령의 기본 칸도 그곳이 된다.
 * - 색은 `"#rrggbb"`, `"#rrggbbaa"`, `"transparent"`, 또는 팔레트 번호(정수).
 * - 명령 하나가 실행 취소 한 단계다.
 */

import {
  type Brush,
  BRUSH_SHAPES,
  type BrushShape,
  MAX_BRUSH_SIZE,
  MIN_BRUSH_SIZE,
  PIXEL_BRUSH,
  stampPoints,
} from "./brush";
import { parseHex, type Rgba } from "./color";
import { clampDuration, type Document, MAX_LAYER_OPACITY } from "./document";
import { type PixelPos } from "./geometry";
import { MAX_IMAGE_SIDE, PixelImage } from "./image";
import { isoBoxFaces, type IsoSize, isoTilePoints } from "./iso";
import {
  ellipsePoints,
  linePoints,
  rectanglePoints,
  MAX_TOLERANCE,
  sameColorRegion,
} from "./raster";

/** 팔레트에 둘 수 있는 최대 색 수. 화면 팔레트(`MAX_PALETTE_COLORS`)와 같다. */
const MAX_PALETTE = 256;
/** `grid` 명령에서 범례에 없으면 건너뛰는 글자. */
const GRID_SKIP_CHARS = new Set([".", " "]);
/** 경고 한 줄에 적는 줄 번호 수. */
const MAX_LISTED_ROWS = 5;
const TRANSPARENT: Rgba = { r: 0, g: 0, b: 0, a: 0 };

/** 명령이 다루는 대상: 문서와 팔레트. */
export interface Workspace {
  document: Document;
  palette: Rgba[];
}

export type ColorSpec = string | number;
export type LayerRef = number | string;
type Point = readonly [number, number];

interface Target {
  layer?: LayerRef;
  frame?: number;
}

/** 아이소 마름모 크기. 숫자 하나면 너비이고 높이는 그 절반(2:1). */
type IsoSizeSpec = number | readonly [number, number];
/** 아이소 마름모의 가장 작은 너비·높이. */
const MIN_ISO_SIDE = 2;

/** 붓. 숫자 하나면 원 모양 그 크기. 없으면 1픽셀. */
type BrushSpec = number | { size: number; shape?: BrushShape };

export type Op =
  | ({ op: "select" } & Target)
  | ({
      op: "pixels";
      points: Point[];
      color: ColorSpec;
      brush?: BrushSpec;
    } & Target)
  | ({
      op: "line";
      from: Point;
      to: Point;
      color: ColorSpec;
      brush?: BrushSpec;
    } & Target)
  | ({
      op: "rect" | "ellipse";
      from: Point;
      to: Point;
      color: ColorSpec;
      filled?: boolean;
      brush?: BrushSpec;
    } & Target)
  | ({
      op: "fill";
      at: Point;
      color: ColorSpec;
      contiguous?: boolean;
      /** 채널마다 허용하는 차이(0~255). */
      tolerance?: number;
      /** 대각선으로 붙은 픽셀까지 잇는다. */
      diagonal?: boolean;
    } & Target)
  | ({
      op: "grid";
      at?: Point;
      rows: string[];
      legend: Record<string, ColorSpec>;
    } & Target)
  | ({
      op: "isoTile";
      at: Point;
      size: IsoSizeSpec;
      color: ColorSpec;
      filled?: boolean;
    } & Target)
  | ({
      op: "isoBox";
      at: Point;
      size: IsoSizeSpec;
      /** 옆면 높이(픽셀). */
      depth: number;
      top: ColorSpec;
      left: ColorSpec;
      right: ColorSpec;
      outline?: ColorSpec;
    } & Target)
  | ({ op: "clear" } & Target)
  | ({ op: "shift"; dx: number; dy: number; wrap?: boolean } & Target)
  | ({ op: "copyCel"; from: Target } & Target)
  | { op: "addLayer"; name?: string }
  | { op: "duplicateLayer"; layer?: LayerRef; name?: string }
  | { op: "deleteLayer"; layer?: LayerRef }
  | { op: "moveLayer"; layer?: LayerRef; by: number }
  | { op: "renameLayer"; layer?: LayerRef; name: string }
  | { op: "setLayerVisible"; layer?: LayerRef; visible: boolean }
  | { op: "setLayerOpacity"; layer?: LayerRef; opacity: number }
  | { op: "setLayerLocked"; layer?: LayerRef; locked: boolean }
  | { op: "mergeDown"; layer?: LayerRef }
  | { op: "flatten" }
  | { op: "addFrame"; copy?: boolean; duration?: number; frame?: number }
  | { op: "deleteFrame"; frame?: number }
  | { op: "setDuration"; frame?: number | "all"; duration: number }
  | { op: "setPalette"; colors: ColorSpec[] }
  | { op: "addColors"; colors: ColorSpec[] };

export type OpName = Op["op"];

/** 실패한 명령의 번호와 이유. */
export class OpError extends Error {
  constructor(
    readonly index: number,
    message: string,
  ) {
    super(`op ${index}: ${message}`);
  }
}

/**
 * 명령을 차례로 실행한다. 하나라도 틀리면 `OpError`를 던진다.
 * 그 전까지 실행한 명령은 문서에 남으므로, 다 되거나 아무것도 안 되게 하려면 호출하는 쪽이 저장하지 않으면 된다.
 * 실행은 됐지만 의도와 다를 수 있는 것(줄 길이가 다른 `grid` 등)은 `"op N: ..."` 경고로 돌려준다.
 */
export function applyOps(
  workspace: Workspace,
  ops: readonly unknown[],
): string[] {
  const warnings: string[] = [];
  ops.forEach((raw, index) => {
    const warn = (message: string) => warnings.push(`op ${index}: ${message}`);
    try {
      applyOp(workspace, parseOp(raw), warn);
    } catch (error) {
      if (error instanceof OpError) throw error;
      throw new OpError(
        index,
        error instanceof Error ? error.message : String(error),
      );
    }
  });
  return warnings;
}

/** 명령 이름 목록. 도움말과 검증에 쓴다. */
export const OP_NAMES: readonly OpName[] = [
  "select",
  "pixels",
  "line",
  "rect",
  "ellipse",
  "fill",
  "grid",
  "isoTile",
  "isoBox",
  "clear",
  "shift",
  "copyCel",
  "addLayer",
  "duplicateLayer",
  "deleteLayer",
  "moveLayer",
  "renameLayer",
  "setLayerVisible",
  "setLayerOpacity",
  "setLayerLocked",
  "mergeDown",
  "flatten",
  "addFrame",
  "deleteFrame",
  "setDuration",
  "setPalette",
  "addColors",
];

// ---- 입력 검사 ----

function parseOp(raw: unknown): Op {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    throw new Error("each op must be an object");
  }
  const name = (raw as { op?: unknown }).op;
  if (typeof name !== "string" || !OP_NAMES.includes(name as OpName)) {
    throw new Error(
      `unknown op ${JSON.stringify(name)}; expected one of ${OP_NAMES.join(", ")}`,
    );
  }
  // 필드 형식은 쓰는 곳에서 하나씩 확인한다.
  return raw as Op;
}

function point(value: unknown, field: string): PixelPos {
  if (
    !Array.isArray(value) ||
    value.length !== 2 ||
    !value.every((v) => Number.isInteger(v))
  ) {
    throw new Error(`${field} must be [x, y] with integers`);
  }
  return { x: value[0], y: value[1] };
}

function integer(value: unknown, field: string): number {
  if (!Number.isInteger(value)) {
    throw new Error(`${field} must be an integer`);
  }
  return value as number;
}

function text(value: unknown, field: string): string {
  if (typeof value !== "string" || value.length === 0) {
    throw new Error(`${field} must be a non-empty string`);
  }
  return value;
}

function tolerance(value: unknown): number {
  if (value === undefined) return 0;
  if (
    !Number.isInteger(value) ||
    (value as number) < 0 ||
    (value as number) > MAX_TOLERANCE
  ) {
    throw new Error(`tolerance must be an integer 0..${MAX_TOLERANCE}`);
  }
  return value as number;
}

function brush(value: unknown): Brush {
  if (value === undefined) return PIXEL_BRUSH;
  const spec = typeof value === "number" ? { size: value } : value;
  if (typeof spec !== "object" || spec === null) {
    throw new Error("brush must be a size or {size, shape}");
  }
  const { size, shape = "circle" } = spec as Record<string, unknown>;
  if (
    !Number.isInteger(size) ||
    (size as number) < MIN_BRUSH_SIZE ||
    (size as number) > MAX_BRUSH_SIZE
  ) {
    throw new Error(
      `brush size must be an integer ${MIN_BRUSH_SIZE}..${MAX_BRUSH_SIZE}`,
    );
  }
  if (!BRUSH_SHAPES.includes(shape as BrushShape)) {
    throw new Error(`brush shape must be ${BRUSH_SHAPES.join(" or ")}`);
  }
  return { size: size as number, shape: shape as BrushShape };
}

function isoSize(value: unknown): IsoSize {
  const [width, height] =
    typeof value === "number"
      ? [value, Math.floor(value / 2)]
      : Array.isArray(value) && value.length === 2
        ? value
        : [NaN, NaN];
  for (const side of [width, height]) {
    if (
      !Number.isInteger(side) ||
      (side as number) < MIN_ISO_SIDE ||
      (side as number) > MAX_IMAGE_SIDE
    ) {
      throw new Error(
        `size must be a width or [width, height], integers ${MIN_ISO_SIDE}..${MAX_IMAGE_SIDE}`,
      );
    }
  }
  return { width: width as number, height: height as number };
}

function bool(value: unknown, field: string, fallback: boolean): boolean {
  if (value === undefined) return fallback;
  if (typeof value !== "boolean") {
    throw new Error(`${field} must be true or false`);
  }
  return value;
}

/** 색 지정을 색으로 바꾼다. */
export function resolveColor(spec: unknown, palette: readonly Rgba[]): Rgba {
  if (typeof spec === "number") {
    const color = Number.isInteger(spec) ? palette[spec] : undefined;
    if (!color) {
      throw new Error(
        `palette index ${spec} is out of range (0..${palette.length - 1})`,
      );
    }
    return color;
  }
  if (typeof spec === "string") {
    if (spec.toLowerCase() === "transparent") return TRANSPARENT;
    const color = parseHex(spec);
    if (color) return color;
  }
  throw new Error(
    `bad color ${JSON.stringify(spec)}; use "#rrggbb", "#rrggbbaa", "transparent" or a palette index`,
  );
}

function layerIndex(document: Document, ref: unknown): number {
  if (typeof ref === "string") {
    const index = document.layers.findIndex((layer) => layer.name === ref);
    if (index < 0) throw new Error(`no layer named ${JSON.stringify(ref)}`);
    return index;
  }
  const index = integer(ref, "layer");
  if (index < 0 || index >= document.layers.length) {
    throw new Error(
      `layer ${index} is out of range (0..${document.layers.length - 1})`,
    );
  }
  return index;
}

function frameIndex(document: Document, ref: unknown): number {
  const index = integer(ref, "frame");
  if (index < 0 || index >= document.frames.length) {
    throw new Error(
      `frame ${index} is out of range (0..${document.frames.length - 1})`,
    );
  }
  return index;
}

/** `layer`·`frame`이 있으면 그 칸을 지금 칸으로 고른다. */
function selectTarget(document: Document, target: Target): void {
  if (target.layer !== undefined) {
    document.selectLayer(layerIndex(document, target.layer));
  }
  if (target.frame !== undefined) {
    document.selectFrame(frameIndex(document, target.frame));
  }
}

// ---- 실행 ----

function applyOp(
  workspace: Workspace,
  op: Op,
  warn: (message: string) => void,
): void {
  const { document, palette } = workspace;
  const color = (spec: unknown) => resolveColor(spec, palette);
  switch (op.op) {
    case "select":
      selectTarget(document, op);
      return;
    case "pixels": {
      selectTarget(document, op);
      if (!Array.isArray(op.points)) throw new Error("points must be a list");
      const points = op.points.map((p, i) => point(p, `points[${i}]`));
      paint(document, stampPoints(points, brush(op.brush)), color(op.color));
      return;
    }
    case "line":
      selectTarget(document, op);
      paint(
        document,
        stampPoints(
          linePoints(point(op.from, "from"), point(op.to, "to")),
          brush(op.brush),
        ),
        color(op.color),
      );
      return;
    case "rect":
    case "ellipse": {
      selectTarget(document, op);
      const shape = op.op === "rect" ? rectanglePoints : ellipsePoints;
      const filled = bool(op.filled, "filled", false);
      paint(
        document,
        stampPoints(
          shape(point(op.from, "from"), point(op.to, "to"), filled),
          brush(op.brush),
        ),
        color(op.color),
      );
      return;
    }
    case "fill": {
      selectTarget(document, op);
      const at = point(op.at, "at");
      if (!document.contains(at)) throw new Error("at is outside the canvas");
      const region = sameColorRegion(
        document.activeCel(),
        document.width,
        document.height,
        at,
        {
          contiguous: bool(op.contiguous, "contiguous", true),
          tolerance: tolerance(op.tolerance),
          connectivity: bool(op.diagonal, "diagonal", false) ? 8 : 4,
        },
      );
      paint(document, maskPoints(region), color(op.color));
      return;
    }
    case "grid":
      selectTarget(document, op);
      drawGrid(workspace, op, warn);
      return;
    case "isoTile":
      selectTarget(document, op);
      paint(
        document,
        isoTilePoints(
          point(op.at, "at"),
          isoSize(op.size),
          bool(op.filled, "filled", false),
        ),
        color(op.color),
      );
      return;
    case "isoBox": {
      selectTarget(document, op);
      const depth = integer(op.depth, "depth");
      if (depth < 0 || depth > MAX_IMAGE_SIDE) {
        throw new Error(`depth must be 0..${MAX_IMAGE_SIDE}`);
      }
      const colors = {
        top: color(op.top),
        left: color(op.left),
        right: color(op.right),
        outline: op.outline === undefined ? null : color(op.outline),
      };
      const faces = isoBoxFaces(
        point(op.at, "at"),
        isoSize(op.size),
        depth,
        colors.outline !== null,
      );
      const pixels: [PixelPos, Rgba][] = [];
      for (const [face, points] of faces) {
        const faceColor = colors[face];
        if (faceColor) for (const pos of points) pixels.push([pos, faceColor]);
      }
      paintColored(document, pixels);
      return;
    }
    case "clear":
      selectTarget(document, op);
      paint(document, celPoints(document), TRANSPARENT);
      return;
    case "shift":
      selectTarget(document, op);
      shiftCel(
        document,
        integer(op.dx, "dx"),
        integer(op.dy, "dy"),
        bool(op.wrap, "wrap", false),
      );
      return;
    case "copyCel": {
      if (typeof op.from !== "object" || op.from === null) {
        throw new Error("from must be { layer, frame }");
      }
      const fromLayer = layerIndex(
        document,
        op.from.layer ?? document.activeLayer,
      );
      const fromFrame = frameIndex(
        document,
        op.from.frame ?? document.activeFrame,
      );
      const source = document.cel(fromLayer, fromFrame)?.clone() ?? null;
      selectTarget(document, op);
      copyInto(document, source);
      return;
    }
    case "addLayer":
      document.addLayer();
      if (op.name !== undefined) {
        document.renameLayer(document.activeLayer, text(op.name, "name"));
      }
      return;
    case "duplicateLayer":
      selectTarget(document, { layer: op.layer });
      document.duplicateLayer();
      if (op.name !== undefined) {
        document.renameLayer(document.activeLayer, text(op.name, "name"));
      }
      return;
    case "deleteLayer":
      selectTarget(document, { layer: op.layer });
      if (!document.deleteLayer()) {
        throw new Error("cannot delete the only layer");
      }
      return;
    case "moveLayer":
      selectTarget(document, { layer: op.layer });
      moveLayer(document, integer(op.by, "by"));
      return;
    case "renameLayer":
      selectTarget(document, { layer: op.layer });
      document.renameLayer(document.activeLayer, text(op.name, "name"));
      return;
    case "setLayerVisible":
      selectTarget(document, { layer: op.layer });
      document.setLayerVisible(
        document.activeLayer,
        bool(op.visible, "visible", true),
      );
      return;
    case "setLayerOpacity": {
      selectTarget(document, { layer: op.layer });
      const opacity = integer(op.opacity, "opacity");
      if (opacity < 0 || opacity > MAX_LAYER_OPACITY) {
        throw new Error(`opacity must be 0 to ${MAX_LAYER_OPACITY}`);
      }
      document.setLayerOpacity(document.activeLayer, opacity);
      return;
    }
    case "setLayerLocked":
      selectTarget(document, { layer: op.layer });
      document.setLayerLocked(
        document.activeLayer,
        bool(op.locked, "locked", true),
      );
      return;
    case "mergeDown":
      selectTarget(document, { layer: op.layer });
      if (!document.mergeDown()) {
        throw new Error(
          "cannot merge down: the layer is the bottom one or it or the one below is locked",
        );
      }
      return;
    case "flatten":
      if (!document.flatten()) {
        throw new Error(
          "cannot flatten: there is only one layer or a layer is locked",
        );
      }
      return;
    case "addFrame":
      selectTarget(document, { frame: op.frame });
      if (bool(op.copy, "copy", false)) document.duplicateFrame();
      else document.addFrame();
      if (op.duration !== undefined) {
        document.setFrameDuration(
          document.activeFrame,
          integer(op.duration, "duration"),
        );
      }
      return;
    case "deleteFrame":
      selectTarget(document, { frame: op.frame });
      if (!document.deleteFrame()) {
        throw new Error("cannot delete the only frame");
      }
      return;
    case "setDuration": {
      const duration = clampDuration(integer(op.duration, "duration"));
      const frames =
        op.frame === "all"
          ? document.frames.map((_, i) => i)
          : [frameIndex(document, op.frame ?? document.activeFrame)];
      for (const frame of frames) document.setFrameDuration(frame, duration);
      return;
    }
    case "setPalette":
    case "addColors": {
      if (!Array.isArray(op.colors)) throw new Error("colors must be a list");
      const colors = op.colors.map((spec) => color(spec));
      const next =
        op.op === "setPalette" ? colors : [...workspace.palette, ...colors];
      if (next.length > MAX_PALETTE) {
        throw new Error(`a palette holds at most ${MAX_PALETTE} colors`);
      }
      workspace.palette = next;
      return;
    }
  }
}

/** 점들을 한 실행 취소 단계로 칠한다. 캔버스 밖 점은 건너뛴다. */
function paint(document: Document, points: Iterable<PixelPos>, color: Rgba) {
  beginOpEdit(document);
  for (const pos of points) {
    if (document.contains(pos)) document.setPixel(pos, color, false);
  }
  document.endEdit();
}

function maskPoints(mask: {
  bounds(): { x: number; y: number; width: number; height: number } | null;
  has(x: number, y: number): boolean;
}): PixelPos[] {
  const bounds = mask.bounds();
  const points: PixelPos[] = [];
  if (!bounds) return points;
  for (let y = bounds.y; y < bounds.y + bounds.height; y++) {
    for (let x = bounds.x; x < bounds.x + bounds.width; x++) {
      if (mask.has(x, y)) points.push({ x, y });
    }
  }
  return points;
}

/** 지금 셀에서 투명하지 않은 픽셀 위치. */
function celPoints(document: Document): PixelPos[] {
  const cel = document.activeCel();
  const points: PixelPos[] = [];
  if (!cel) return points;
  for (let i = 0; i < cel.width * cel.height; i++) {
    if (cel.at(i).a !== 0) points.push(cel.positionOf(i));
  }
  return points;
}

/**
 * 글자 격자로 그린다. 범례에 없는 `.`과 공백은 건너뛰고, 그 밖의 모르는 글자는 오류다.
 * 줄 길이가 서로 다르거나 칠할 칸이 캔버스 밖에 있으면 경고한다. 한 글자를 더 쓰거나 빼면
 * 오류 없이 그림이 밀려서, 결과를 보기 전에는 알아채기 어렵기 때문이다.
 */
function drawGrid(
  workspace: Workspace,
  op: Extract<Op, { op: "grid" }>,
  warn: (message: string) => void,
): void {
  const origin = op.at === undefined ? { x: 0, y: 0 } : point(op.at, "at");
  if (!Array.isArray(op.rows) || !op.rows.every((r) => typeof r === "string")) {
    throw new Error("rows must be a list of strings");
  }
  if (typeof op.legend !== "object" || op.legend === null) {
    throw new Error("legend must map characters to colors");
  }
  const legend = new Map<string, Rgba>();
  for (const [char, spec] of Object.entries(op.legend)) {
    if ([...char].length !== 1) {
      throw new Error(
        `legend key ${JSON.stringify(char)} must be one character`,
      );
    }
    legend.set(char, resolveColor(spec, workspace.palette));
  }
  warnRowLengths(op.rows, warn);
  const { document } = workspace;
  const outside = new Set<number>();
  const pixels: [PixelPos, Rgba][] = [];
  op.rows.forEach((row, dy) => {
    [...row].forEach((char, dx) => {
      const color = legend.get(char);
      if (color) {
        const pos = { x: origin.x + dx, y: origin.y + dy };
        if (!document.contains(pos)) outside.add(dy);
        pixels.push([pos, color]);
      } else if (!GRID_SKIP_CHARS.has(char)) {
        throw new Error(
          `row ${dy} uses ${JSON.stringify(char)}, which is not in the legend`,
        );
      }
    });
  });
  if (outside.size > 0) {
    const rows = [...outside]
      .slice(0, MAX_LISTED_ROWS)
      .map((dy) => `${dy} (length ${[...op.rows[dy]!].length})`);
    const more =
      outside.size > MAX_LISTED_ROWS
        ? ` and ${outside.size - MAX_LISTED_ROWS} more`
        : "";
    warn(
      `grid paints outside the ${document.width}x${document.height} canvas from at [${origin.x}, ${origin.y}] in row ${rows.join(", ")}${more}; those cells were skipped`,
    );
  }
  paintColored(document, pixels);
}

/** 줄 길이가 첫 줄과 다르면 경고한다. */
function warnRowLengths(rows: string[], warn: (message: string) => void) {
  const lengths = rows.map((row) => [...row].length);
  const first = lengths[0];
  const odd = lengths
    .map((length, dy) => ({ length, dy }))
    .filter(({ length }) => length !== first);
  if (odd.length === 0) return;
  const listed = odd
    .slice(0, MAX_LISTED_ROWS)
    .map(({ dy, length }) => `row ${dy} is ${length}`);
  const more =
    odd.length > MAX_LISTED_ROWS
      ? ` and ${odd.length - MAX_LISTED_ROWS} more`
      : "";
  warn(
    `grid rows differ in length: row 0 is ${first}, ${listed.join(", ")}${more}`,
  );
}

/** 픽셀마다 다른 색으로 한 실행 취소 단계에 칠한다. 캔버스 밖 점은 건너뛴다. */
function paintColored(document: Document, pixels: [PixelPos, Rgba][]) {
  beginOpEdit(document);
  for (const [pos, color] of pixels) {
    if (document.contains(pos)) document.setPixel(pos, color, false);
  }
  document.endEdit();
}

/** 지금 셀 그림을 옮긴다. `wrap`이면 밀려난 부분이 반대편으로 돌아온다. */
function shiftCel(document: Document, dx: number, dy: number, wrap: boolean) {
  const source = document.activeCel()?.clone();
  if (!source) return;
  const { width, height } = document;
  const shifted = new PixelImage(width, height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let tx = x + dx;
      let ty = y + dy;
      if (wrap) {
        tx = ((tx % width) + width) % width;
        ty = ((ty % height) + height) % height;
      } else if (tx < 0 || ty < 0 || tx >= width || ty >= height) {
        continue;
      }
      shifted.setAt(ty * width + tx, source.at(y * width + x));
    }
  }
  copyInto(document, shifted);
}

/** 지금 셀을 `image`로 통째로 바꾼다(`null`이면 비운다). */
function copyInto(document: Document, image: PixelImage | null): void {
  const points: PixelPos[] = [];
  for (let y = 0; y < document.height; y++) {
    for (let x = 0; x < document.width; x++) points.push({ x, y });
  }
  beginOpEdit(document);
  for (const pos of points) {
    const color = image?.get(pos) ?? TRANSPARENT;
    document.setPixel(pos, color, false);
  }
  document.endEdit();
}

/** 픽셀 편집 묶음을 연다. 잠긴 레이어면 조용히 넘어가지 않고 오류로 알린다. */
function beginOpEdit(document: Document): void {
  if (document.layer.locked) {
    throw new Error(
      `layer ${document.activeLayer} "${document.layer.name}" is locked; unlock it with setLayerLocked`,
    );
  }
  document.beginEdit();
}

function moveLayer(document: Document, by: number): void {
  const step = Math.sign(by);
  for (let i = 0; i < Math.abs(by); i++) {
    if (!document.moveLayer(step)) {
      throw new Error("the layer cannot move that far");
    }
  }
}
