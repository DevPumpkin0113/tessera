//! 실행 취소 기록. 편집 하나는 바뀐 픽셀들의 이전 값과 이후 값이다.

use crate::Rgba;

/// 기록할 최대 편집 수. 넘으면 가장 오래된 것부터 버린다.
const MAX_EDITS: usize = 512;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) struct PixelChange {
    pub index: usize,
    pub before: Rgba,
    pub after: Rgba,
}

#[derive(Debug)]
pub(crate) struct Edit {
    id: u64,
    changes: Vec<PixelChange>,
}

impl Edit {
    pub fn new(changes: Vec<PixelChange>) -> Self {
        Self { id: 0, changes }
    }

    pub fn changes(&self) -> &[PixelChange] {
        &self.changes
    }
}

#[derive(Debug, Default)]
pub(crate) struct History {
    undo: Vec<Edit>,
    redo: Vec<Edit>,
    next_id: u64,
    /// 저장할 때 맨 위에 있던 편집 id. `None`은 편집이 하나도 없던 상태다.
    saved_top: Option<u64>,
    /// 저장 시점의 편집을 기록 한도 때문에 버렸으면 다시 그 상태로 돌아올 수 없다.
    saved_dropped: bool,
}

impl History {
    pub fn push(&mut self, mut edit: Edit) {
        self.next_id += 1;
        edit.id = self.next_id;
        self.undo.push(edit);
        self.redo.clear();
        if self.undo.len() > MAX_EDITS {
            let dropped = self.undo.remove(0);
            // 저장 시점이 버린 편집 이하(또는 편집이 없던 처음)면 실행 취소로 다시 갈 수 없다.
            if self.saved_top.is_none_or(|saved| saved <= dropped.id) {
                self.saved_dropped = true;
            }
        }
    }

    pub fn can_undo(&self) -> bool {
        !self.undo.is_empty()
    }

    pub fn can_redo(&self) -> bool {
        !self.redo.is_empty()
    }

    /// 맨 위 편집을 redo 쪽으로 옮기고 돌려준다. 적용은 호출한 쪽이 한다.
    pub fn undo(&mut self) -> Option<&Edit> {
        let edit = self.undo.pop()?;
        self.redo.push(edit);
        self.redo.last()
    }

    pub fn redo(&mut self) -> Option<&Edit> {
        let edit = self.redo.pop()?;
        self.undo.push(edit);
        self.undo.last()
    }

    pub fn mark_saved(&mut self) {
        self.saved_top = self.top_id();
        self.saved_dropped = false;
    }

    pub fn is_modified(&self) -> bool {
        self.saved_dropped || self.saved_top != self.top_id()
    }

    fn top_id(&self) -> Option<u64> {
        self.undo.last().map(|edit| edit.id)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn edit() -> Edit {
        Edit::new(vec![PixelChange {
            index: 0,
            before: Rgba::TRANSPARENT,
            after: Rgba::BLACK,
        }])
    }

    #[test]
    fn oldest_edits_are_dropped_past_limit() {
        let mut history = History::default();
        for _ in 0..MAX_EDITS + 10 {
            history.push(edit());
        }
        let mut count = 0;
        while history.undo().is_some() {
            count += 1;
        }
        assert_eq!(count, MAX_EDITS);
    }

    #[test]
    fn dropping_the_saved_edit_keeps_document_modified() {
        let mut history = History::default();
        history.push(edit());
        history.mark_saved();
        for _ in 0..MAX_EDITS {
            history.push(edit());
        }
        while history.undo().is_some() {}
        assert!(history.is_modified());
    }

    #[test]
    fn dropping_edits_after_an_unsaved_start_keeps_document_modified() {
        let mut history = History::default();
        for _ in 0..MAX_EDITS + 1 {
            history.push(edit());
        }
        while history.undo().is_some() {}
        assert!(history.is_modified());
    }
}
