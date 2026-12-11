/** 실행 취소 기록. 편집 하나는 되돌리기·다시 하기를 아는 객체다. */

/** 기록할 최대 편집 수. 넘으면 가장 오래된 것부터 버린다. */
export const MAX_EDITS = 512;

export interface Edit {
  undo(): void;
  redo(): void;
}

interface Entry {
  readonly id: number;
  readonly edit: Edit;
}

export class History {
  private undoStack: Entry[] = [];
  private redoStack: Entry[] = [];
  private nextId = 0;
  /** 저장할 때 맨 위에 있던 편집 id. `null`은 편집이 하나도 없던 상태다. */
  private savedTop: number | null = null;
  /** 저장 시점의 편집을 기록 한도 때문에 버렸으면 다시 그 상태로 돌아올 수 없다. */
  private savedDropped = false;
  /** 묶는 중이면 들어온 편집을 모아 두었다가 `endGroup`에서 한 단계로 넣는다. */
  private group: Edit[] | null = null;

  push(edit: Edit): void {
    if (this.group) {
      this.group.push(edit);
      return;
    }
    this.nextId += 1;
    this.undoStack.push({ id: this.nextId, edit });
    this.redoStack = [];
    if (this.undoStack.length > MAX_EDITS) {
      const dropped = this.undoStack.shift()!;
      // 저장 시점이 버린 편집 이하(또는 편집이 없던 처음)면 실행 취소로 다시 갈 수 없다.
      if (this.savedTop === null || this.savedTop <= dropped.id) {
        this.savedDropped = true;
      }
    }
  }

  /** 이후 `push`를 모은다. 묶음은 겹쳐 열 수 없다. */
  beginGroup(): void {
    if (this.group) throw new Error("edit group already open");
    this.group = [];
  }

  /** 모은 편집을 실행 취소 한 단계로 넣는다. 모은 것이 없으면 아무것도 넣지 않는다. */
  endGroup(): void {
    const edits = this.group ?? [];
    this.group = null;
    if (edits.length === 0) return;
    this.push(
      edits.length === 1
        ? edits[0]
        : {
            undo: () => [...edits].reverse().forEach((edit) => edit.undo()),
            redo: () => edits.forEach((edit) => edit.redo()),
          },
    );
  }

  /** 묶음을 기록하지 않고 닫는다. 이미 적용된 편집을 돌려주니 되돌리는 것은 호출한 쪽이 한다. */
  cancelGroup(): Edit[] {
    const edits = this.group ?? [];
    this.group = null;
    return edits;
  }

  /** 맨 위 편집 `count`개를 실행 취소 한 단계로 합친다. 따로 기록된 뒤에 한 동작으로 묶을 때 쓴다. */
  joinTop(count: number): void {
    if (count < 2 || this.undoStack.length < count) return;
    const edits = this.undoStack.splice(-count).map((entry) => entry.edit);
    this.group = edits;
    this.endGroup();
  }

  /** 맨 위 편집을 다시 하기로 남기지 않고 꺼낸다. 되돌리는 것은 호출한 쪽이 한다. */
  dropTop(): Edit | null {
    return this.undoStack.pop()?.edit ?? null;
  }

  canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  /** 맨 위 편집을 redo 쪽으로 옮기고 돌려준다. 적용은 호출한 쪽이 한다. */
  undo(): Edit | null {
    const entry = this.undoStack.pop();
    if (!entry) {
      return null;
    }
    this.redoStack.push(entry);
    return entry.edit;
  }

  redo(): Edit | null {
    const entry = this.redoStack.pop();
    if (!entry) {
      return null;
    }
    this.undoStack.push(entry);
    return entry.edit;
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
