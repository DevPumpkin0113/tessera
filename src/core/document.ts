import {
  colorsEqual,
  packColor,
  type Rgba,
  TRANSPARENT,
  unpackColor,
} from "./color";
import { applyInk, type Ink } from "./ink";
import { type PixelPos, type PixelRect, unionRect } from "./geometry";
import { type Edit, History } from "./history";
import { compositeFrame, mergeCels } from "./composite";
import { isValidSize, PixelImage } from "./image";
import { type Mask } from "./mask";

/** 새 프레임의 기본 길이(ms). */
export const DEFAULT_FRAME_DURATION = 100;
export const MIN_FRAME_DURATION = 1;
export const MAX_FRAME_DURATION = 65535;
/** 레이어 불투명도 최댓값. .aseprite와 같이 0~255로 둔다. */
export const MAX_LAYER_OPACITY = 255;

/**
 * 레이어. `cels[프레임]`이 그 프레임의 그림이고, 아무것도 그리지 않은 칸은 `null`이다.
 * 셀 그림은 늘 캔버스 크기다.
 */
export interface Layer {
  readonly id: number;
  name: string;
  visible: boolean;
  /** 0~255. 합칠 때 셀 픽셀의 알파에 곱한다. */
  opacity: number;
  /** 잠긴 레이어는 픽셀을 바꾸지 않는다(그리기·지우기·옮기기·합치기). .aseprite의 Editable 반대다. */
  locked: boolean;
  readonly cels: (PixelImage | null)[];
}

/** 불투명도를 0~255 정수로 맞춘다. */
export function clampOpacity(opacity: number): number {
  return Math.round(Math.min(Math.max(opacity, 0), MAX_LAYER_OPACITY));
}

/** 프레임 길이를 허용 범위의 정수로 맞춘다. 숫자가 아니면 기본 길이. */
export function clampDuration(duration: number): number {
  if (!Number.isFinite(duration)) {
    return DEFAULT_FRAME_DURATION;
  }
  return Math.round(
    Math.min(Math.max(duration, MIN_FRAME_DURATION), MAX_FRAME_DURATION),
  );
}

/** 문서를 만들 때 넘기는 레이어 내용. */
export interface LayerSource {
  readonly name: string;
  readonly visible: boolean;
  readonly opacity?: number;
  readonly locked?: boolean;
  readonly cels: readonly (PixelImage | null)[];
}

export interface Frame {
  duration: number;
}

/** 진행 중인 픽셀 편집. 픽셀 번호 → 처음 값과 마지막 값. */
interface PendingPixels {
  readonly layerId: number;
  readonly frame: number;
  image: PixelImage | null;
  createdCel: boolean;
  readonly changes: Map<number, { before: number; after: number }>;
}

/**
 * 편집 중인 문서. 구조는 Aseprite와 같다: 레이어(아래 → 위) × 프레임, 칸마다 셀 그림.
 *
 * - 픽셀 편집 묶음(`beginEdit` ~ `endEdit`) 하나와 레이어·프레임 조작 하나가 각각 실행 취소 한 단계다.
 * - 픽셀은 늘 지금 레이어·프레임의 셀에 그린다. 선택 영역이 있으면 그 안에만 그린다.
 * - 화면에 다시 그릴 영역(`takeDirty`)과 내용이 바뀐 횟수(`revision`)를 알려 준다.
 */
export class Document {
  /** 캔버스 크기. `resizeCanvas`로만 바뀐다. */
  private size: { width: number; height: number };
  /** 아래에서 위 순서. */
  readonly layers: Layer[] = [];
  readonly frames: Frame[] = [];
  activeLayer = 0;
  activeFrame = 0;
  /** 선택 영역. 실행 취소 기록에는 남기지 않는다. */
  selection: Mask | null = null;
  /** 그림이나 구조가 바뀔 때마다 늘어난다. 썸네일처럼 비싼 화면이 다시 그릴지 판단한다. */
  revision = 0;

  private nextLayerId = 1;
  private dirty: PixelRect | null = null;
  private readonly history = new History();
  private pending: PendingPixels | null = null;
  /** 끄는 중인 불투명도 슬라이더의 레이어와 끌기 전 값. */
  private opacityPreview: { layer: Layer; before: number } | null = null;

  private constructor(width: number, height: number) {
    this.size = { width, height };
  }

  get width(): number {
    return this.size.width;
  }

  get height(): number {
    return this.size.height;
  }

  static blank(width: number, height: number): Document {
    const document = new Document(width, height);
    document.frames.push({ duration: DEFAULT_FRAME_DURATION });
    document.layers.push(document.newLayer([null]));
    return document;
  }

  /** 그림 하나로 레이어 하나, 프레임 하나짜리 문서를 만든다. PNG 열기가 쓴다. */
  static fromImage(image: PixelImage): Document {
    const document = new Document(image.width, image.height);
    document.frames.push({ duration: DEFAULT_FRAME_DURATION });
    document.layers.push(document.newLayer([image]));
    return document;
  }

  /**
   * 레이어(아래 → 위)와 프레임 길이로 문서를 만든다. .aseprite 열기가 쓴다.
   * 레이어마다 `cels`는 프레임 수만큼이고, 셀 그림은 캔버스 크기다.
   */
  static fromLayers(
    width: number,
    height: number,
    layers: readonly LayerSource[],
    durations: readonly number[],
  ): Document {
    if (layers.length === 0 || durations.length === 0) {
      throw new Error("A document needs at least one layer and one frame.");
    }
    const document = new Document(width, height);
    for (const duration of durations) {
      document.frames.push({ duration: clampDuration(duration) });
    }
    for (const source of layers) {
      const cels = durations.map((_, frame) => {
        const cel = source.cels[frame] ?? null;
        if (cel && (cel.width !== width || cel.height !== height)) {
          throw new Error("Cel size does not match the canvas.");
        }
        return cel;
      });
      const layer = document.newLayer(cels, source.name);
      layer.visible = source.visible;
      layer.opacity = clampOpacity(source.opacity ?? MAX_LAYER_OPACITY);
      layer.locked = source.locked ?? false;
      document.layers.push(layer);
    }
    document.activeLayer = document.layers.length - 1;
    return document;
  }

  get layer(): Layer {
    return this.layers[this.activeLayer];
  }

  cel(layerIndex: number, frame: number): PixelImage | null {
    return this.layers[layerIndex]?.cels[frame] ?? null;
  }

  /** 지금 레이어·프레임의 셀. 비어 있으면 `null`. */
  activeCel(): PixelImage | null {
    return this.cel(this.activeLayer, this.activeFrame);
  }

  // ---- 픽셀 편집 ----

  /**
   * 픽셀 편집 묶음을 시작한다. 이미 진행 중이면 그대로 이어 간다.
   * 지금 레이어가 잠겨 있으면 시작하지 않아, 이어지는 픽셀 편집이 모두 아무 일도 하지 않는다.
   */
  beginEdit(): void {
    if (!this.pending && this.layer.locked) return;
    this.pending ??= {
      layerId: this.layer.id,
      frame: this.activeFrame,
      image: this.activeCel(),
      createdCel: false,
      changes: new Map(),
    };
  }

  isEditing(): boolean {
    return this.pending !== null;
  }

  /**
   * 픽셀을 바꾼다. 편집 묶음 안에서만 쓴다. 바뀌었으면 `true`.
   * `clip`이면 선택 영역 밖은 건너뛴다. 옮긴 픽셀을 내려놓을 때는 `false`로 부른다.
   */
  setPixel(pos: PixelPos, color: Rgba, clip = true): boolean {
    const pending = this.pending;
    if (!pending || !this.contains(pos)) {
      return false;
    }
    if (clip && this.selection && !this.selection.has(pos.x, pos.y)) {
      return false;
    }
    const index = pos.y * this.width + pos.x;
    if (!pending.image) {
      if (color.a === 0) {
        return false;
      }
      pending.image = new PixelImage(this.width, this.height);
      pending.createdCel = true;
      this.layerById(pending.layerId)!.cels[pending.frame] = pending.image;
    }
    const image = pending.image;
    const before = image.at(index);
    if (colorsEqual(before, color)) {
      return false;
    }
    image.setAt(index, color);
    const after = packColor(color);
    const existing = pending.changes.get(index);
    if (existing) {
      existing.after = after;
    } else {
      pending.changes.set(index, { before: packColor(before), after });
    }
    this.markDirty({ x: pos.x, y: pos.y, width: 1, height: 1 });
    return true;
  }

  /**
   * 잉크로 픽셀을 칠한다. 편집 묶음을 시작할 때의 값 위에 섞으므로, 한 획 안에서 같은 픽셀을
   * 여러 번 지나가도 반투명 색이 겹겹이 진해지지 않는다. 바뀌었으면 `true`.
   */
  inkPixel(pos: PixelPos, color: Rgba, ink: Ink): boolean {
    const pending = this.pending;
    if (!pending || !this.contains(pos)) {
      return false;
    }
    const index = pos.y * this.width + pos.x;
    const change = pending.changes.get(index);
    const before = change
      ? unpackColor(change.before)
      : (pending.image?.at(index) ?? TRANSPARENT);
    const painted = applyInk(before, color, ink);
    return painted !== null && this.setPixel(pos, painted);
  }

  /** 진행 중인 편집에서 바꾼 픽셀 하나를 편집 전 값으로 되돌린다. Pixel-perfect가 모서리를 지울 때 쓴다. */
  revertPixel(pos: PixelPos): void {
    const pending = this.pending;
    if (!pending?.image || !this.contains(pos)) {
      return;
    }
    const index = pos.y * this.width + pos.x;
    const change = pending.changes.get(index);
    if (!change) {
      return;
    }
    pending.image.setAt(index, unpackColor(change.before));
    pending.changes.delete(index);
    this.markDirty({ x: pos.x, y: pos.y, width: 1, height: 1 });
  }

  /** 진행 중인 편집에서 바꾼 픽셀을 처음 값으로 되돌린다. 묶음은 열어 둔다. 도형 미리보기가 쓴다. */
  revertPending(): void {
    const pending = this.pending;
    if (!pending?.image) {
      return;
    }
    this.applyChanges(pending.image, pending.changes, "before");
    pending.changes.clear();
  }

  /** 편집 묶음을 끝내고 바뀐 픽셀이 있으면 기록한다. 기록했으면 `true`. */
  endEdit(): boolean {
    const pending = this.pending;
    this.pending = null;
    if (!pending) {
      return false;
    }
    const changes = [...pending.changes].filter(
      ([, change]) => change.before !== change.after,
    );
    const layer = this.layerById(pending.layerId);
    if (changes.length === 0 || !pending.image) {
      // 셀을 만들었지만 결국 아무것도 그리지 않았으면 만들기 전으로 돌린다.
      if (pending.createdCel && layer) {
        layer.cels[pending.frame] = null;
      }
      return false;
    }
    const image = pending.image;
    const recorded = new Map(changes);
    const { layerId, frame, createdCel } = pending;
    this.history.push({
      undo: () => {
        this.focus(layerId, frame);
        this.applyChanges(image, recorded, "before");
        if (createdCel) {
          this.layerById(layerId)!.cels[frame] = null;
        }
      },
      redo: () => {
        this.focus(layerId, frame);
        if (createdCel) {
          this.layerById(layerId)!.cels[frame] = image;
        }
        this.applyChanges(image, recorded, "after");
      },
    });
    this.revision += 1;
    return true;
  }

  // ---- 레이어 ----

  selectLayer(index: number): void {
    if (index >= 0 && index < this.layers.length && !this.pending) {
      this.activeLayer = index;
    }
  }

  /** 지금 레이어 바로 위에 빈 레이어를 만든다. */
  addLayer(): void {
    const layer = this.newLayer(this.frames.map(() => null));
    this.insertLayer(layer, this.activeLayer + 1);
  }

  duplicateLayer(): void {
    const source = this.layer;
    const layer = this.newLayer(
      source.cels.map((cel) => cel?.clone() ?? null),
      `${source.name} copy`,
    );
    layer.visible = source.visible;
    layer.opacity = source.opacity;
    layer.locked = source.locked;
    this.insertLayer(layer, this.activeLayer + 1);
  }

  /**
   * 왼쪽 위를 맞춰 캔버스 크기를 바꾼다. 모든 셀을 새 크기로 바꾸고 선택 영역은 푼다.
   * 크기가 같거나 픽셀 편집 중이면 `false`.
   */
  resizeCanvas(width: number, height: number): boolean {
    if (!isValidSize(width, height)) {
      throw new RangeError(`canvas size ${width}x${height} is out of range`);
    }
    if (this.pending || (width === this.width && height === this.height)) {
      return false;
    }
    const before = {
      size: this.size,
      cels: this.layers.map((l) => [...l.cels]),
    };
    const after = {
      size: { width, height },
      cels: before.cels.map((cels) =>
        cels.map((cel) => cel?.resized(width, height) ?? null),
      ),
    };
    const apply = (state: typeof before) => {
      this.size = state.size;
      this.selection = null;
      this.layers.forEach((layer, index) => {
        layer.cels.splice(0, layer.cels.length, ...state.cels[index]);
      });
    };
    this.record({ redo: () => apply(after), undo: () => apply(before) });
    return true;
  }

  /** 지금 레이어를 지운다. 레이어가 하나뿐이면 지우지 않는다. */
  deleteLayer(): boolean {
    if (this.layers.length <= 1 || this.pending) {
      return false;
    }
    const index = this.activeLayer;
    const layer = this.layers[index];
    this.record({
      redo: () => {
        this.layers.splice(index, 1);
        this.activeLayer = Math.min(index, this.layers.length - 1);
      },
      undo: () => {
        this.layers.splice(index, 0, layer);
        this.activeLayer = index;
      },
    });
    return true;
  }

  /** 지금 레이어를 위(+1)·아래(-1)로 옮긴다. */
  moveLayer(delta: number): boolean {
    return this.moveLayerTo(this.activeLayer, this.activeLayer + delta);
  }

  /** 레이어를 `to` 자리로 옮기고 그 레이어를 고른다. 레이어 목록 끌기가 쓴다. */
  moveLayerTo(from: number, to: number): boolean {
    const count = this.layers.length;
    if (
      from === to ||
      from < 0 ||
      from >= count ||
      to < 0 ||
      to >= count ||
      this.pending
    ) {
      return false;
    }
    const previous = this.activeLayer;
    const move = (a: number, b: number) => {
      const [layer] = this.layers.splice(a, 1);
      this.layers.splice(b, 0, layer);
    };
    this.record({
      redo: () => {
        move(from, to);
        this.activeLayer = to;
      },
      undo: () => {
        move(to, from);
        this.activeLayer = previous;
      },
    });
    return true;
  }

  /** 지금 레이어를 바로 아래 레이어와 합칠 수 있는지. 맨 아래거나 둘 중 하나가 잠겼으면 안 된다. */
  canMergeDown(): boolean {
    const index = this.activeLayer;
    return (
      index > 0 &&
      !this.layers[index].locked &&
      !this.layers[index - 1].locked &&
      !this.pending
    );
  }

  /**
   * 지금 레이어를 바로 아래 레이어에 덮어 합친다(지금 레이어의 불투명도를 픽셀에 적용한다).
   * 숨긴 레이어도 합친다. 결과는 아래 레이어의 이름·보이기·불투명도를 그대로 갖는다.
   */
  mergeDown(): boolean {
    if (!this.canMergeDown()) return false;
    const index = this.activeLayer;
    const upper = this.layers[index];
    const lower = this.layers[index - 1];
    const before = [...lower.cels];
    const after = this.frames.map((_, frame) =>
      mergeCels(
        lower.cels[frame],
        upper.cels[frame],
        upper.opacity,
        this.width,
        this.height,
      ),
    );
    this.record({
      redo: () => {
        after.forEach((cel, frame) => (lower.cels[frame] = cel));
        this.layers.splice(index, 1);
        this.activeLayer = index - 1;
      },
      undo: () => {
        before.forEach((cel, frame) => (lower.cels[frame] = cel));
        this.layers.splice(index, 0, upper);
        this.activeLayer = index;
      },
    });
    return true;
  }

  /** 모든 레이어를 합칠 수 있는지. 레이어가 하나뿐이거나 잠긴 레이어가 있으면 안 된다. */
  canFlatten(): boolean {
    return (
      this.layers.length > 1 &&
      this.layers.every((layer) => !layer.locked) &&
      !this.pending
    );
  }

  /** 보이는 레이어를 화면에 보이는 대로 합쳐 레이어 하나로 만든다. 숨긴 레이어는 버린다. */
  flatten(): boolean {
    if (!this.canFlatten()) return false;
    const cels = this.frames.map((_, frame) => {
      const image = compositeFrame(this, frame);
      return image.isEmpty() ? null : image;
    });
    const flattened = this.newLayer(cels, "Flattened");
    const before = [...this.layers];
    const previous = this.activeLayer;
    this.record({
      redo: () => {
        this.layers.splice(0, this.layers.length, flattened);
        this.activeLayer = 0;
      },
      undo: () => {
        this.layers.splice(0, this.layers.length, ...before);
        this.activeLayer = previous;
      },
    });
    return true;
  }

  renameLayer(index: number, name: string): void {
    const layer = this.layers[index];
    const trimmed = name.trim();
    if (!layer || !trimmed || trimmed === layer.name || this.pending) {
      return;
    }
    const before = layer.name;
    this.record({
      redo: () => (layer.name = trimmed),
      undo: () => (layer.name = before),
    });
  }

  /** 잠그기·풀기. 보이기처럼 실행 취소 기록에는 남기지 않는다. */
  setLayerLocked(index: number, locked: boolean): void {
    const layer = this.layers[index];
    if (layer && layer.locked !== locked && !this.pending) {
      layer.locked = locked;
      this.revision += 1;
    }
  }

  /**
   * 이 레이어만 보이게 한다. 이미 이것만 보이고 있으면 모두 보이게 되돌린다(눈 단추 Alt+누르기).
   * 보이기처럼 실행 취소 기록에는 남기지 않는다.
   */
  soloLayer(index: number): void {
    const layer = this.layers[index];
    if (!layer) return;
    const alone =
      layer.visible &&
      this.layers.every((other) => other === layer || !other.visible);
    for (const other of this.layers) other.visible = alone || other === layer;
    this.changed();
  }

  /** 보이기·숨기기. Aseprite처럼 실행 취소 기록에는 남기지 않는다. */
  setLayerVisible(index: number, visible: boolean): void {
    const layer = this.layers[index];
    if (layer && layer.visible !== visible) {
      layer.visible = visible;
      this.changed();
    }
  }

  /**
   * 불투명도를 바꾸고 실행 취소 한 단계로 기록한다.
   * 슬라이더를 끄는 동안은 `previewLayerOpacity`로 바꾸고, 놓을 때 이것을 부르면 끌기 전 값에서 한 단계가 된다.
   */
  setLayerOpacity(index: number, opacity: number): void {
    const layer = this.layers[index];
    const preview = this.opacityPreview;
    this.opacityPreview = null;
    if (!layer || !Number.isFinite(opacity) || this.pending) {
      if (preview) {
        preview.layer.opacity = preview.before;
        this.changed();
      }
      return;
    }
    const before = preview?.layer === layer ? preview.before : layer.opacity;
    const value = clampOpacity(opacity);
    if (value === before) {
      if (layer.opacity !== value) {
        layer.opacity = value;
        this.changed();
      }
      return;
    }
    this.record({
      redo: () => (layer.opacity = value),
      undo: () => (layer.opacity = before),
    });
  }

  /** 기록하지 않고 불투명도만 바꿔 보여 준다. 끝나면 `setLayerOpacity`를 불러야 한다. */
  previewLayerOpacity(index: number, opacity: number): void {
    const layer = this.layers[index];
    if (!layer || !Number.isFinite(opacity) || this.pending) return;
    if (this.opacityPreview?.layer !== layer) {
      if (this.opacityPreview) {
        this.opacityPreview.layer.opacity = this.opacityPreview.before;
      }
      this.opacityPreview = { layer, before: layer.opacity };
    }
    layer.opacity = clampOpacity(opacity);
    this.changed();
  }

  // ---- 프레임 ----

  selectFrame(index: number): void {
    if (index >= 0 && index < this.frames.length && !this.pending) {
      this.activeFrame = index;
      this.markAllDirty();
    }
  }

  /** 지금 프레임 바로 뒤에 빈 프레임을 만든다. */
  addFrame(): void {
    this.insertFrame(
      this.activeFrame + 1,
      { duration: this.frames[this.activeFrame].duration },
      this.layers.map(() => null),
    );
  }

  /** 지금 프레임을 복제해 바로 뒤에 넣는다. */
  duplicateFrame(): void {
    const frame = this.activeFrame;
    this.insertFrame(
      frame + 1,
      { duration: this.frames[frame].duration },
      this.layers.map((layer) => layer.cels[frame]?.clone() ?? null),
    );
  }

  /** 지금 프레임을 지운다. 프레임이 하나뿐이면 지우지 않는다. */
  deleteFrame(): boolean {
    if (this.frames.length <= 1 || this.pending) {
      return false;
    }
    const index = this.activeFrame;
    const frame = this.frames[index];
    const cels = this.layers.map((layer) => layer.cels[index]);
    const layers = [...this.layers];
    this.record({
      redo: () => {
        this.frames.splice(index, 1);
        layers.forEach((layer) => layer.cels.splice(index, 1));
        this.activeFrame = Math.min(index, this.frames.length - 1);
      },
      undo: () => {
        this.frames.splice(index, 0, frame);
        layers.forEach((layer, i) => layer.cels.splice(index, 0, cels[i]));
        this.activeFrame = index;
      },
    });
    return true;
  }

  setFrameDuration(index: number, duration: number): void {
    const frame = this.frames[index];
    const value = clampDuration(duration);
    if (
      !frame ||
      !Number.isFinite(duration) ||
      frame.duration === value ||
      this.pending
    ) {
      return;
    }
    const before = frame.duration;
    this.record({
      redo: () => (frame.duration = value),
      undo: () => (frame.duration = before),
    });
  }

  // ---- 실행 취소·저장 ----

  canUndo(): boolean {
    return !this.isEditing() && this.history.canUndo();
  }

  canRedo(): boolean {
    return !this.isEditing() && this.history.canRedo();
  }

  /** 마지막 편집을 되돌린다. 편집 중이거나 되돌릴 것이 없으면 `false`. */
  undo(): boolean {
    if (this.isEditing()) {
      return false;
    }
    const edit = this.history.undo();
    edit?.undo();
    if (edit) this.changed();
    return edit !== null;
  }

  redo(): boolean {
    if (this.isEditing()) {
      return false;
    }
    const edit = this.history.redo();
    edit?.redo();
    if (edit) this.changed();
    return edit !== null;
  }

  /**
   * `run` 안의 편집을 실행 취소 한 단계로 묶는다. 에이전트가 보낸 명령 묶음처럼 여러 편집을 한 번에 되돌리게 한다.
   * `run`이 던지면 그 안에서 한 편집을 모두 되돌리고 다시 던진다.
   */
  group<T>(run: () => T): T {
    this.history.beginGroup();
    try {
      const result = run();
      this.history.endGroup();
      return result;
    } catch (error) {
      this.revertPending();
      this.endEdit();
      const edits = this.history.cancelGroup();
      [...edits].reverse().forEach((edit) => edit.undo());
      this.changed();
      throw error;
    }
  }

  /** 맨 위 편집 `count`개를 실행 취소 한 단계로 합친다. */
  joinLastEdits(count: number): void {
    this.history.joinTop(count);
  }

  /** 맨 위 편집을 되돌리고 다시 하기에도 남기지 않는다. */
  discardLastEdit(): void {
    const edit = this.history.dropTop();
    if (!edit) return;
    edit.undo();
    this.changed();
  }

  /** 저장한 뒤로 바뀌었는지. 실행 취소로 저장 시점에 돌아오면 다시 `false`가 된다. */
  isModified(): boolean {
    return this.history.isModified();
  }

  markSaved(): void {
    this.history.markSaved();
  }

  // ---- 다시 그릴 영역 ----

  /** 지난 호출 이후 바뀐 영역을 꺼낸다. */
  takeDirty(): PixelRect | null {
    const dirty = this.dirty;
    this.dirty = null;
    return dirty;
  }

  markDirty(rect: PixelRect): void {
    this.dirty = this.dirty ? unionRect(this.dirty, rect) : rect;
  }

  markAllDirty(): void {
    this.markDirty({ x: 0, y: 0, width: this.width, height: this.height });
  }

  contains(pos: PixelPos): boolean {
    return (
      pos.x >= 0 && pos.y >= 0 && pos.x < this.width && pos.y < this.height
    );
  }

  // ---- 내부 ----

  private newLayer(cels: (PixelImage | null)[], name?: string): Layer {
    const id = this.nextLayerId++;
    return {
      id,
      name: name ?? `Layer ${id}`,
      visible: true,
      opacity: MAX_LAYER_OPACITY,
      locked: false,
      cels,
    };
  }

  private layerById(id: number): Layer | undefined {
    return this.layers.find((layer) => layer.id === id);
  }

  private insertLayer(layer: Layer, index: number): void {
    if (this.pending) {
      return;
    }
    const previous = this.activeLayer;
    this.record({
      redo: () => {
        this.layers.splice(index, 0, layer);
        this.activeLayer = index;
      },
      undo: () => {
        this.layers.splice(index, 1);
        this.activeLayer = previous;
      },
    });
  }

  private insertFrame(
    index: number,
    frame: Frame,
    cels: (PixelImage | null)[],
  ): void {
    if (this.pending) {
      return;
    }
    const previous = this.activeFrame;
    const layers = [...this.layers];
    this.record({
      redo: () => {
        this.frames.splice(index, 0, frame);
        layers.forEach((layer, i) => layer.cels.splice(index, 0, cels[i]));
        this.activeFrame = index;
      },
      undo: () => {
        this.frames.splice(index, 1);
        layers.forEach((layer) => layer.cels.splice(index, 1));
        this.activeFrame = previous;
      },
    });
  }

  /** 구조 편집을 적용하고 기록한다. */
  private record(edit: Edit): void {
    edit.redo();
    this.history.push(edit);
    this.changed();
  }

  /** 실행 취소한 편집이 있던 레이어·프레임으로 옮겨 바뀐 것이 보이게 한다. */
  private focus(layerId: number, frame: number): void {
    const index = this.layers.findIndex((layer) => layer.id === layerId);
    if (index >= 0) this.activeLayer = index;
    if (frame < this.frames.length) this.activeFrame = frame;
  }

  private changed(): void {
    this.revision += 1;
    this.markAllDirty();
  }

  private applyChanges(
    image: PixelImage,
    changes: ReadonlyMap<number, { before: number; after: number }>,
    side: "before" | "after",
  ): void {
    for (const [index, change] of changes) {
      image.setAt(index, unpackColor(change[side]));
      const pos = image.positionOf(index);
      this.markDirty({ x: pos.x, y: pos.y, width: 1, height: 1 });
    }
  }
}
