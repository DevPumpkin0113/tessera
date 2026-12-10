/**
 * tessera CLI: 화면 없이 그림 파일을 만들고 고치는 에이전트용 입구.
 * 실행: `tessera <명령> ...`(npm link로 등록한 전역 명령, `bin/tessera.js`) 또는 저장소 안에서 `npm run -s tessera -- <명령> ...`.
 * 사용법은 `help`, 명령 목록은 `ops`.
 * 결과는 표준 출력에 JSON(또는 덤프 글자), 실패는 표준 오류에 한 줄로 쓰고 종료 코드 1을 돌려준다.
 */

import { readFileSync, writeFileSync } from "node:fs";
import { basename, extname } from "node:path";
import { parseArgs } from "node:util";
import { applyOps, compositeFrame, Document, PixelImage, toHex } from "../core";
import { DEFAULT_PALETTE } from "../editor/palette";
import {
  isSpritePath,
  type LoadedFile,
  loadFile,
  saveFile,
  writePng,
} from "./io";
import { applyLive, LIVE_TARGET, type LiveDocument, loadLive } from "./live";
import { dumpImage, renderSheet } from "./preview";
import { buildSheet } from "./sheet";

const DEFAULT_SIZE = 32;
const MAX_SIDE = 4096;

const HELP = `tessera — pixel art from the command line (for agents)

Usage: tessera <command> [options]
       (inside this repository also: npm run -s tessera -- <command>)

Commands:
  new <file> [--size WxH] [--frames N] [--duration MS] [--empty-palette]
      Create a sprite (.aseprite). Default 32x32, 1 frame, 16-color palette.
  info <file>
      Print size, layers, frames, palette and non-empty cel bounds as JSON.
  apply <file> [ops.json | -] [--ops JSON] [-o OUT] [--preview PNG]
      Run edit ops (see \`ops\`) and save to <file> or OUT. Nothing is saved if
      any op fails. --preview also writes a sheet of all frames.
  dump <file> [--frame N] [--layer L] [--json]
      Print pixels as a character grid with a legend ('.' = transparent).
      Without --layer it shows visible layers merged. --json prints
      {legend, rows}, which the \`grid\` op accepts as is.
  render <file> -o PNG [--frame N] [--scale S] [--columns C] [--no-checker]
      Write an enlarged preview. Without --frame all frames go into one sheet,
      left to right, wrapping every C frames (default 8).
  export <file> -o PNG [--frame N]
      Write one frame at 1x with visible layers merged.
  export <file> -o PNG --sheet [--columns C]
      Write all frames at 1x into one sprite sheet with no gaps (one row
      unless --columns), plus PNG-name.json in Aseprite's JSON array format
      (frames with x/y/w/h and duration in ms, meta.frameTags). Use this for
      game engines; \`render\` sheets have gaps and a checker.
  ops
      Describe the edit ops.

Files: .aseprite/.ase keep layers, frames and palette. .png (and other images)
can be read; writing .png keeps one frame merged.

Live editing: give @live instead of <file> to work on the document open in
the running tessera app, while a person edits it too.
  apply @live ops.json [--preview PNG]
      All ops become one undo step in the app; if any op fails nothing
      changes. -o is not allowed (the person saves in the app). Ops without
      "layer"/"frame" draw where the person is, so select a target first.
      The person's selected layer and frame stay as they were.
  info | dump | render | export @live
      Read the open document, unsaved changes included (pixels being moved
      with the move tool are not).
If the person is mid-stroke the app waits for the stroke to end.`;

const OPS_HELP = `Edit ops: a JSON list run in order. Coordinates are canvas pixels; layer and
frame numbers start at 0 (layer 0 is the bottom). "layer" may also be a name.
Colors: "#rrggbb", "#rrggbbaa", "transparent", or a palette index.
Drawing ops take optional "layer" and "frame"; they also become the target of
later ops. With @live a whole apply is one undo step in the app.

  {"op":"select","layer":1,"frame":2}
  {"op":"pixels","points":[[1,2],[3,4]],"color":"#ff004d"}
  {"op":"line","from":[0,0],"to":[7,7],"color":0}
  {"op":"rect","from":[1,1],"to":[6,4],"color":"#000","filled":true}
  {"op":"ellipse","from":[8,8],"to":[15,15],"color":8,"filled":true}
  {"op":"fill","at":[3,3],"color":"#29adff","contiguous":true}
      fill also takes "tolerance" (0..255 per channel) and "diagonal".
      pixels, line, rect and ellipse take "brush": a size (round) or
      {"size":3,"shape":"square"}; default 1 pixel.
  {"op":"grid","at":[0,0],"rows":["..rr..",".rrrr."],"legend":{"r":"#ff004d"}}
      '.' and ' ' are skipped unless the legend maps them; map a char to
      "transparent" to erase. Rows of different lengths and cells that fall
      outside the canvas are reported in "warnings".
  {"op":"isoTile","at":[0,0],"size":32,"color":3,"filled":true}
      Quarter-view (isometric) diamond in the box at "at" with "size" width
      (height = width/2) or [w,h]. Even widths give clean 2-pixel steps, and
      neighbouring tiles at (±w/2, ±h/2) meet with no gaps or overlap; tile
      (i,j) of a map goes at origin + ((i-j)*w/2, (i+j)*h/2).
  {"op":"isoBox","at":[0,0],"size":32,"depth":12,"top":"#9adf6b",
   "left":"#5a9e3a","right":"#3d6b28","outline":"#1a1c2c"}
      Isometric block: the top diamond as in isoTile, side faces "depth"
      pixels tall below it (total height h + depth). "outline" is optional.
      Draw a map back to front (increasing i+j) so nearer blocks cover.
  {"op":"clear"}                         erase the current cel
  {"op":"shift","dx":1,"dy":0,"wrap":false}
  {"op":"copyCel","from":{"layer":0,"frame":0},"frame":3}
  {"op":"addLayer","name":"shadow"}      above the current layer, selected
  {"op":"duplicateLayer","layer":0,"name":"copy"}
  {"op":"deleteLayer","layer":"shadow"}
  {"op":"moveLayer","layer":0,"by":1}
  {"op":"renameLayer","layer":0,"name":"body"}
  {"op":"setLayerVisible","layer":1,"visible":false}
  {"op":"setLayerOpacity","layer":1,"opacity":128}   0 to 255
  {"op":"setLayerLocked","layer":1,"locked":true}   drawing ops on it fail
  {"op":"mergeDown","layer":2}          into the layer below, using its opacity
  {"op":"flatten"}                       visible layers into one; hidden dropped
  {"op":"addFrame","copy":false,"duration":120}   after the current frame, selected
  {"op":"deleteFrame","frame":3}
  {"op":"setDuration","frame":"all","duration":100}
  {"op":"setPalette","colors":["#000000","#ffffff"]}
      Replaces the whole palette, including the 16 default colors \`new\`
      adds (use \`new --empty-palette\` to start empty). Pixels keep their
      colors; palette indexes in later ops refer to the new list.
  {"op":"addColors","colors":["#ff004d"]}`;

class UsageError extends Error {}

async function main(argv: string[]): Promise<void> {
  const [command, ...rest] = argv;
  switch (command) {
    case "new":
      return await commandNew(rest);
    case "info":
      return await commandInfo(rest);
    case "apply":
      return await commandApply(rest);
    case "dump":
      return await commandDump(rest);
    case "render":
      return await commandRender(rest);
    case "export":
      return await commandExport(rest);
    case "ops":
      return print(OPS_HELP);
    case undefined:
    case "help":
    case "--help":
    case "-h":
      return print(HELP);
    default:
      throw new UsageError(`unknown command: ${command}`);
  }
}

async function commandNew(args: string[]): Promise<void> {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      size: { type: "string" },
      frames: { type: "string" },
      duration: { type: "string" },
      "empty-palette": { type: "boolean" },
    },
  });
  const file = onePath(positionals);
  if (file === LIVE_TARGET) {
    throw new UsageError("new makes a file; create the document in the app");
  }
  if (!isSpritePath(file)) {
    throw new UsageError("new creates .aseprite files");
  }
  const [width, height] = parseSize(values.size);
  const document = Document.blank(width, height);
  const frames = positiveInt(values.frames ?? "1", "--frames");
  const ops: unknown[] = [];
  for (let i = 1; i < frames; i++) ops.push({ op: "addFrame" });
  if (values.duration !== undefined) {
    ops.push({
      op: "setDuration",
      frame: "all",
      duration: positiveInt(values.duration, "--duration"),
    });
  }
  ops.push({ op: "select", frame: 0 });
  const workspace = {
    document,
    palette: values["empty-palette"] ? [] : [...DEFAULT_PALETTE],
  };
  applyOps(workspace, ops);
  saveFile(file, workspace.document, workspace.palette);
  printJson({ ok: true, file, ...summary(workspace.document) });
}

async function commandInfo(args: string[]): Promise<void> {
  const { positionals } = parseArgs({ args, allowPositionals: true });
  const file = onePath(positionals);
  const loaded = await load(file);
  const { document, palette, warnings } = loaded;
  printJson({
    file,
    ...liveFields(loaded),
    width: document.width,
    height: document.height,
    layers: document.layers.map((layer, index) => ({
      index,
      name: layer.name,
      visible: layer.visible,
      opacity: layer.opacity,
      locked: layer.locked,
    })),
    durations: document.frames.map((frame) => frame.duration),
    palette: palette.map(toHex),
    cels: celBounds(document),
    warnings,
  });
}

async function commandApply(args: string[]): Promise<void> {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      ops: { type: "string" },
      output: { type: "string", short: "o" },
      preview: { type: "string" },
    },
  });
  const [file, opsFile, ...extra] = positionals;
  if (!file || extra.length > 0 || (opsFile && values.ops)) {
    throw new UsageError(
      "usage: apply <file> [ops.json | -] [--ops JSON] [-o OUT] [--preview PNG]",
    );
  }
  const source =
    values.ops ??
    (opsFile === undefined
      ? null
      : readFileSync(opsFile === "-" ? 0 : opsFile, "utf8"));
  if (source === null) throw new UsageError("give ops as a file, - or --ops");
  const ops = parseOps(source);
  if (file === LIVE_TARGET) return applyToLive(ops, values);
  const { document, palette, warnings } = loadFile(file);
  const workspace = { document, palette };
  const opWarnings = applyOps(workspace, ops);
  const output = values.output ?? file;
  // 미리보기를 먼저 만들어, 만들 수 없으면 저장하기 전에 실패하게 한다.
  const preview = values.preview
    ? renderSheet(document, allFrames(document))
    : null;
  const saveWarnings = saveFile(output, document, workspace.palette);
  if (values.preview && preview) writePng(values.preview, preview);
  printJson({
    ok: true,
    file: output,
    ops: ops.length,
    ...summary(document),
    ...(values.preview ? { preview: values.preview } : {}),
    warnings: [...warnings, ...opWarnings, ...saveWarnings],
  });
}

async function commandDump(args: string[]): Promise<void> {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      frame: { type: "string" },
      layer: { type: "string" },
      json: { type: "boolean" },
    },
  });
  const file = onePath(positionals);
  const { document, palette } = await load(file);
  const frame = frameArg(document, values.frame);
  let source = "visible layers merged";
  let image = compositeFrame(document, frame);
  if (values.layer !== undefined) {
    const layer = layerArg(document, values.layer);
    image =
      document.cel(layer, frame) ??
      new PixelImage(document.width, document.height);
    source = `layer ${layer} (${document.layers[layer].name})`;
  }
  const dump = dumpImage(image, palette);
  if (values.json) return printJson(dump);
  const legend = Object.entries(dump.legend)
    .map(([symbol, color]) => `${symbol} ${color}`)
    .join(" | ");
  print(
    [
      `# ${file} frame ${frame}, ${source}, ${document.width}x${document.height}`,
      `# legend: . transparent${legend ? ` | ${legend}` : ""}`,
      ...dump.rows,
    ].join("\n"),
  );
}

async function commandRender(args: string[]): Promise<void> {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      output: { type: "string", short: "o" },
      frame: { type: "string" },
      scale: { type: "string" },
      columns: { type: "string" },
      "no-checker": { type: "boolean" },
    },
  });
  const file = onePath(positionals);
  if (!values.output) throw new UsageError("render needs -o <png>");
  const { document } = await load(file);
  const frames =
    values.frame === undefined
      ? allFrames(document)
      : [frameArg(document, values.frame)];
  const image = renderSheet(document, frames, {
    scale:
      values.scale === undefined
        ? undefined
        : positiveInt(values.scale, "--scale"),
    columns:
      values.columns === undefined
        ? undefined
        : positiveInt(values.columns, "--columns"),
    checker: !values["no-checker"],
  });
  writePng(values.output, image);
  printJson({
    ok: true,
    file: values.output,
    width: image.width,
    height: image.height,
    frames,
  });
}

async function commandExport(args: string[]): Promise<void> {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      output: { type: "string", short: "o" },
      frame: { type: "string" },
      sheet: { type: "boolean" },
      columns: { type: "string" },
    },
  });
  const file = onePath(positionals);
  if (!values.output) throw new UsageError("export needs -o <png>");
  const { document } = await load(file);
  if (values.sheet) {
    if (values.frame !== undefined) {
      throw new UsageError("--sheet writes every frame; drop --frame");
    }
    const output = values.output;
    // 받은 경로 모양(구분자)을 그대로 두고 확장자만 바꾼다.
    const dataPath = `${output.slice(0, output.length - extname(output).length)}.json`;
    const { image, data } = buildSheet(
      document,
      basename(file, extname(file)),
      basename(output),
      values.columns === undefined
        ? undefined
        : positiveInt(values.columns, "--columns"),
    );
    writePng(output, image);
    writeFileSync(dataPath, `${JSON.stringify(data, null, 1)}\n`);
    return printJson({
      ok: true,
      file: output,
      data: dataPath,
      frames: data.frames.length,
      columns: data.meta.columns,
      width: image.width,
      height: image.height,
    });
  }
  if (values.columns !== undefined) {
    throw new UsageError("--columns needs --sheet");
  }
  const frame = frameArg(document, values.frame);
  writePng(values.output, compositeFrame(document, frame));
  printJson({ ok: true, file: values.output, frame });
}

/** `apply @live`: 앱에 명령을 보내고, 미리보기는 적용한 뒤의 문서로 만든다. */
async function applyToLive(
  ops: unknown[],
  values: { output?: string; preview?: string },
): Promise<void> {
  if (values.output) {
    throw new UsageError(
      "-o does not work with @live; save in the app, or export @live",
    );
  }
  const result = await applyLive(ops);
  if (values.preview) {
    const { document } = await loadLive();
    writePng(values.preview, renderSheet(document, allFrames(document)));
  }
  printJson({
    ok: true,
    file: LIVE_TARGET,
    appFile: result.appFile,
    ops: result.ops,
    width: result.width,
    height: result.height,
    layers: result.layers,
    frames: result.frames,
    ...(values.preview ? { preview: values.preview } : {}),
    warnings: result.warnings,
  });
}

// ---- 도움 함수 ----

/** 파일을 읽는다. `@live`면 실행 중인 앱의 문서를 받아 온다. */
function load(file: string): Promise<LoadedFile | LiveDocument> {
  return file === LIVE_TARGET ? loadLive() : Promise.resolve(loadFile(file));
}

function liveFields(loaded: LoadedFile | LiveDocument) {
  return "appFile" in loaded
    ? { appFile: loaded.appFile, modified: loaded.modified, dev: loaded.dev }
    : {};
}

function parseOps(source: string): unknown[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(source);
  } catch (error) {
    throw new UsageError(`ops are not valid JSON: ${(error as Error).message}`);
  }
  if (Array.isArray(parsed)) return parsed;
  if (typeof parsed === "object" && parsed !== null) return [parsed];
  throw new UsageError("ops must be a JSON list of op objects");
}

function onePath(positionals: string[]): string {
  if (positionals.length !== 1) throw new UsageError("expected one file");
  return positionals[0];
}

function parseSize(value: string | undefined): [number, number] {
  if (value === undefined) return [DEFAULT_SIZE, DEFAULT_SIZE];
  const match = /^(\d+)(?:x(\d+))?$/i.exec(value);
  const width = match ? Number(match[1]) : NaN;
  const height = match?.[2] ? Number(match[2]) : width;
  const valid = (side: number) => side >= 1 && side <= MAX_SIDE;
  if (!valid(width) || !valid(height)) {
    throw new UsageError(`--size must be WxH within 1..${MAX_SIDE}`);
  }
  return [width, height];
}

function positiveInt(value: string, name: string): number {
  const number = Number(value);
  if (!Number.isInteger(number) || number < 1) {
    throw new UsageError(`${name} must be a positive integer`);
  }
  return number;
}

function frameArg(document: Document, value: string | undefined): number {
  if (value === undefined) return 0;
  const frame = Number(value);
  if (
    !Number.isInteger(frame) ||
    frame < 0 ||
    frame >= document.frames.length
  ) {
    throw new UsageError(`--frame must be 0..${document.frames.length - 1}`);
  }
  return frame;
}

function layerArg(document: Document, value: string): number {
  const byName = document.layers.findIndex((layer) => layer.name === value);
  if (byName >= 0) return byName;
  const index = Number(value);
  if (
    !Number.isInteger(index) ||
    index < 0 ||
    index >= document.layers.length
  ) {
    throw new UsageError(`no layer ${JSON.stringify(value)}`);
  }
  return index;
}

function allFrames(document: Document): number[] {
  return document.frames.map((_, index) => index);
}

function summary(document: Document) {
  return {
    width: document.width,
    height: document.height,
    layers: document.layers.length,
    frames: document.frames.length,
  };
}

/** 비어 있지 않은 셀마다 투명하지 않은 픽셀을 감싸는 사각형. */
function celBounds(document: Document) {
  const cels: {
    layer: number;
    frame: number;
    bounds: [number, number, number, number];
  }[] = [];
  document.layers.forEach((layer, layerIndex) => {
    layer.cels.forEach((image, frame) => {
      if (!image) return;
      let [left, top, right, bottom] = [Infinity, Infinity, -1, -1];
      for (let i = 0; i < image.width * image.height; i++) {
        if (image.at(i).a === 0) continue;
        const { x, y } = image.positionOf(i);
        left = Math.min(left, x);
        top = Math.min(top, y);
        right = Math.max(right, x);
        bottom = Math.max(bottom, y);
      }
      if (right >= 0) {
        cels.push({
          layer: layerIndex,
          frame,
          bounds: [left, top, right - left + 1, bottom - top + 1],
        });
      }
    });
  });
  return cels;
}

function print(text: string): void {
  process.stdout.write(`${text}\n`);
}

/** 들여쓴 JSON. 숫자·글자만 든 배열은 한 줄로 적어 길이를 줄인다. */
function printJson(value: unknown): void {
  print(formatJson(value, ""));
}

function formatJson(value: unknown, indent: string): string {
  if (typeof value !== "object" || value === null) {
    return JSON.stringify(value) ?? "null";
  }
  const inner = `${indent}  `;
  if (Array.isArray(value)) {
    if (value.every((item) => typeof item !== "object" || item === null)) {
      return `[${value.map((item) => JSON.stringify(item)).join(", ")}]`;
    }
    const items = value.map((item) => inner + formatJson(item, inner));
    return `[\n${items.join(",\n")}\n${indent}]`;
  }
  const entries = Object.entries(value).filter(([, v]) => v !== undefined);
  if (entries.length === 0) return "{}";
  const lines = entries.map(
    ([key, v]) => `${inner}${JSON.stringify(key)}: ${formatJson(v, inner)}`,
  );
  return `{\n${lines.join(",\n")}\n${indent}}`;
}

main(process.argv.slice(2)).catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(`error: ${message}\n`);
  if (error instanceof UsageError) process.stderr.write("see: tessera help\n");
  process.exitCode = 1;
});
