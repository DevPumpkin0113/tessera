import { describe, expect, it } from "vitest";
import { History, MAX_EDITS } from "./history";

const change = [{ index: 0, before: 0, after: 1 }];

describe("History", () => {
  it("drops oldest edits past the limit", () => {
    const history = new History();
    for (let i = 0; i < MAX_EDITS + 10; i++) history.push(change);
    let count = 0;
    while (history.undo()) count++;
    expect(count).toBe(MAX_EDITS);
  });

  it("stays modified after the saved edit is dropped", () => {
    const history = new History();
    history.push(change);
    history.markSaved();
    for (let i = 0; i < MAX_EDITS; i++) history.push(change);
    while (history.undo());
    expect(history.isModified()).toBe(true);
  });

  it("stays modified after edits from an unsaved start are dropped", () => {
    const history = new History();
    for (let i = 0; i < MAX_EDITS + 1; i++) history.push(change);
    while (history.undo());
    expect(history.isModified()).toBe(true);
  });
});
