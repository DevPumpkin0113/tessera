/** 실행 취소 기록. 편집 하나는 바뀐 픽셀들의 이전 값과 이후 값이다. */

/** 기록할 최대 편집 수. 넘으면 가장 오래된 것부터 버린다. */
export const MAX_EDITS = 512;

/** 바뀐 픽셀 하나. 색은 `packColor`로 묶은 값이다. */
export interface PixelChange {
  readonly index: number;
  readonly before: number;
  readonly after: number;
}

export interface Edit {
  readonly id: number;
  readonly changes: readonly PixelChange[];
}

export class History {
  private undoStack: Edit[] = [];
  private redoStack: Edit[] = [];
  private nextId = 0;
  /** 저장할 때 맨 위에 있던 편집 id. `null`은 편집이 하나도 없던 상태다. */
  private savedTop: number | null = null;
  /** 저장 시점의 편집을 기록 한도 때문에 버렸으면 다시 그 상태로 돌아올 수 없다. */
  private savedDropped = false;

  push(changes: readonly PixelChange[]): void {
    this.nextId += 1;
    this.undoStack.push({ id: this.nextId, changes });
    this.redoStack = [];
    if (this.undoStack.length > MAX_EDITS) {
      const dropped = this.undoStack.shift()!;
      // 저장 시점이 버린 편집 이하(또는 편집이 없던 처음)면 실행 취소로 다시 갈 수 없다.
      if (this.savedTop === null || this.savedTop <= dropped.id) {
        this.savedDropped = true;
      }
    }
  }

  canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  /** 맨 위 편집을 redo 쪽으로 옮기고 돌려준다. 적용은 호출한 쪽이 한다. */
  undo(): Edit | null {
    const edit = this.undoStack.pop();
    if (!edit) {
      return null;
    }
    this.redoStack.push(edit);
    return edit;
  }

  redo(): Edit | null {
    const edit = this.redoStack.pop();
    if (!edit) {
      return null;
    }
    this.undoStack.push(edit);
    return edit;
  }

  markSaved(): void {
    this.savedTop = this.topId();
    this.savedDropped = false;
  }

  isModified(): boolean {
    return this.savedDropped || this.savedTop !== this.topId();
  }

  private topId(): number | null {
    return this.undoStack.at(-1)?.id ?? null;
  }
}
