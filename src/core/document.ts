import { colorsEqual, packColor, type Rgba, unpackColor } from "./color";
import { type PixelPos, type PixelRect, unionRect } from "./geometry";
import { History, type PixelChange } from "./history";
import { PixelImage } from "./image";

/**
 * 편집 중인 문서.
 *
 * - 바뀐 영역을 모아 두어 렌더러가 그 부분만 다시 올리게 한다.
 * - 편집 묶음(`beginEdit` ~ `endEdit`) 하나를 실행 취소 한 단계로 기록한다.
 *   Aseprite처럼 획 하나가 한 단계다.
 */
export class Document {
  readonly image: PixelImage;
  private dirty: PixelRect | null = null;
  private readonly history = new History();
  /** 진행 중인 편집. 픽셀 번호 → 처음 값과 마지막 값. */
  private pending: Map<number, { before: number; after: number }> | null = null;

  constructor(image: PixelImage) {
    this.image = image;
  }

  static blank(width: number, height: number): Document {
    return new Document(new PixelImage(width, height));
  }

  get width(): number {
    return this.image.width;
  }

  get height(): number {
    return this.image.height;
  }

  /** 편집 묶음을 시작한다. 이미 진행 중이면 그대로 이어 간다. */
  beginEdit(): void {
    this.pending ??= new Map();
  }

  /** 편집 묶음을 끝내고 바뀐 픽셀이 있으면 기록한다. 기록했으면 `true`. */
  endEdit(): boolean {
    const pending = this.pending;
    this.pending = null;
    if (!pending) {
      return false;
    }
    const changes: PixelChange[] = [];
    for (const [index, change] of pending) {
      if (change.before !== change.after) {
        changes.push({ index, ...change });
      }
    }
    if (changes.length === 0) {
      return false;
    }
    this.history.push(changes);
    return true;
  }

  isEditing(): boolean {
    return this.pending !== null;
  }

  /** 픽셀을 바꾼다. 편집 묶음 안이면 실행 취소 기록에 남긴다. 바뀌었으면 `true`. */
  setPixel(pos: PixelPos, color: Rgba): boolean {
    const index = this.image.indexOf(pos);
    if (index < 0) {
      return false;
    }
    const before = this.image.at(index);
    if (colorsEqual(before, color)) {
      return false;
    }
    this.image.setAt(index, color);
    if (this.pending) {
      const after = packColor(color);
      const existing = this.pending.get(index);
      if (existing) {
        existing.after = after;
      } else {
        this.pending.set(index, { before: packColor(before), after });
      }
    }
    this.markDirty({ x: pos.x, y: pos.y, width: 1, height: 1 });
    return true;
  }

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
    if (!edit) {
      return false;
    }
    this.apply(edit.changes, "before");
    return true;
  }

  /** 되돌린 편집을 다시 적용한다. */
  redo(): boolean {
    if (this.isEditing()) {
      return false;
    }
    const edit = this.history.redo();
    if (!edit) {
      return false;
    }
    this.apply(edit.changes, "after");
    return true;
  }

  /** 저장한 뒤로 바뀌었는지. 실행 취소로 저장 시점에 돌아오면 다시 `false`가 된다. */
  isModified(): boolean {
    return this.history.isModified();
  }

  markSaved(): void {
    this.history.markSaved();
  }

  /** 지난 호출 이후 바뀐 영역을 꺼낸다. */
  takeDirty(): PixelRect | null {
    const dirty = this.dirty;
    this.dirty = null;
    return dirty;
  }

  private apply(
    changes: readonly PixelChange[],
    side: "before" | "after",
  ): void {
    for (const change of changes) {
      this.image.setAt(change.index, unpackColor(change[side]));
      const pos = this.image.positionOf(change.index);
      this.markDirty({ x: pos.x, y: pos.y, width: 1, height: 1 });
    }
  }

  private markDirty(rect: PixelRect): void {
    this.dirty = this.dirty ? unionRect(this.dirty, rect) : rect;
  }
}
