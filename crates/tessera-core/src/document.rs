use std::collections::HashMap;

use crate::history::{Edit, History, PixelChange};
use crate::{Image, PixelPos, PixelRect, Rgba};

/// 편집 중인 문서.
///
/// - 바뀐 영역을 모아 두어 렌더러가 그 부분만 다시 올리게 한다.
/// - 편집 묶음(`begin_edit` ~ `end_edit`) 하나를 실행 취소 한 단계로 기록한다.
///   Aseprite처럼 획 하나가 한 단계다.
#[derive(Debug)]
pub struct Document {
    image: Image,
    dirty: Option<PixelRect>,
    history: History,
    /// 진행 중인 편집. 픽셀 인덱스 → 처음 값과 마지막 값.
    pending: Option<HashMap<usize, PixelChange>>,
}

impl Document {
    pub fn new(width: u32, height: u32) -> Self {
        Self::from_image(Image::new(width, height))
    }

    pub fn from_image(image: Image) -> Self {
        Self {
            image,
            dirty: None,
            history: History::default(),
            pending: None,
        }
    }

    pub fn image(&self) -> &Image {
        &self.image
    }

    pub fn width(&self) -> u32 {
        self.image.width()
    }

    pub fn height(&self) -> u32 {
        self.image.height()
    }

    /// 편집 묶음을 시작한다. 이미 진행 중이면 그대로 이어 간다.
    pub fn begin_edit(&mut self) {
        self.pending.get_or_insert_with(HashMap::new);
    }

    /// 편집 묶음을 끝내고 바뀐 픽셀이 있으면 기록한다. 기록했으면 `true`.
    pub fn end_edit(&mut self) -> bool {
        let Some(pending) = self.pending.take() else {
            return false;
        };
        let changes: Vec<PixelChange> = pending
            .into_values()
            .filter(|change| change.before != change.after)
            .collect();
        if changes.is_empty() {
            return false;
        }
        self.history.push(Edit::new(changes));
        true
    }

    pub fn is_editing(&self) -> bool {
        self.pending.is_some()
    }

    /// 픽셀을 바꾼다. 편집 묶음 안이면 실행 취소 기록에 남긴다.
    pub fn set_pixel(&mut self, pos: PixelPos, color: Rgba) -> bool {
        let Some(index) = self.image.index(pos) else {
            return false;
        };
        let before = self.image.at(index);
        if before == color {
            return false;
        }
        self.image.set_at(index, color);
        if let Some(pending) = &mut self.pending {
            pending
                .entry(index)
                .and_modify(|change| change.after = color)
                .or_insert(PixelChange {
                    index,
                    before,
                    after: color,
                });
        }
        self.mark_dirty(PixelRect::pixel(pos.x as u32, pos.y as u32));
        true
    }

    pub fn can_undo(&self) -> bool {
        !self.is_editing() && self.history.can_undo()
    }

    pub fn can_redo(&self) -> bool {
        !self.is_editing() && self.history.can_redo()
    }

    /// 마지막 편집을 되돌린다. 편집 중이거나 되돌릴 것이 없으면 `false`.
    pub fn undo(&mut self) -> bool {
        if self.is_editing() {
            return false;
        }
        let Some(edit) = self.history.undo() else {
            return false;
        };
        let changes: Vec<(usize, Rgba)> =
            edit.changes().iter().map(|c| (c.index, c.before)).collect();
        self.apply(&changes);
        true
    }

    /// 되돌린 편집을 다시 적용한다.
    pub fn redo(&mut self) -> bool {
        if self.is_editing() {
            return false;
        }
        let Some(edit) = self.history.redo() else {
            return false;
        };
        let changes: Vec<(usize, Rgba)> =
            edit.changes().iter().map(|c| (c.index, c.after)).collect();
        self.apply(&changes);
        true
    }

    /// 저장한 뒤로 바뀌었는지. 실행 취소로 저장 시점에 돌아오면 다시 `false`가 된다.
    pub fn is_modified(&self) -> bool {
        self.history.is_modified()
    }

    pub fn mark_saved(&mut self) {
        self.history.mark_saved();
    }

    /// 지난 호출 이후 바뀐 영역을 꺼낸다.
    pub fn take_dirty(&mut self) -> Option<PixelRect> {
        self.dirty.take()
    }

    fn apply(&mut self, changes: &[(usize, Rgba)]) {
        for &(index, color) in changes {
            self.image.set_at(index, color);
            let pos = self.image.position_of(index);
            self.mark_dirty(PixelRect::pixel(pos.x as u32, pos.y as u32));
        }
    }

    fn mark_dirty(&mut self, rect: PixelRect) {
        self.dirty = Some(match self.dirty {
            Some(existing) => existing.union(&rect),
            None => rect,
        });
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn paint(document: &mut Document, pixels: &[(i32, i32)], color: Rgba) {
        document.begin_edit();
        for &(x, y) in pixels {
            document.set_pixel(PixelPos::new(x, y), color);
        }
        document.end_edit();
    }

    fn pixel(document: &Document, x: i32, y: i32) -> Rgba {
        document.image().get(PixelPos::new(x, y)).unwrap()
    }

    #[test]
    fn dirty_accumulates_and_resets() {
        let mut document = Document::new(8, 8);
        document.set_pixel(PixelPos::new(1, 1), Rgba::BLACK);
        document.set_pixel(PixelPos::new(5, 3), Rgba::BLACK);
        assert_eq!(document.take_dirty(), Some(PixelRect::new(1, 1, 5, 3)));
        assert_eq!(document.take_dirty(), None);
    }

    #[test]
    fn unchanged_pixel_is_not_dirty() {
        let mut document = Document::new(2, 2);
        document.set_pixel(PixelPos::new(0, 0), Rgba::TRANSPARENT);
        assert_eq!(document.take_dirty(), None);
    }

    #[test]
    fn undo_reverts_whole_edit_and_redo_reapplies() {
        let mut document = Document::new(4, 4);
        paint(&mut document, &[(0, 0), (1, 0)], Rgba::BLACK);
        paint(&mut document, &[(2, 0)], Rgba::WHITE);

        assert!(document.undo());
        assert_eq!(pixel(&document, 2, 0), Rgba::TRANSPARENT);
        assert_eq!(pixel(&document, 1, 0), Rgba::BLACK);

        assert!(document.undo());
        assert_eq!(pixel(&document, 0, 0), Rgba::TRANSPARENT);
        assert!(!document.undo());

        assert!(document.redo());
        assert_eq!(pixel(&document, 1, 0), Rgba::BLACK);
        assert_eq!(pixel(&document, 2, 0), Rgba::TRANSPARENT);
    }

    #[test]
    fn pixel_painted_twice_in_one_edit_restores_original() {
        let mut document = Document::new(2, 2);
        document.begin_edit();
        document.set_pixel(PixelPos::new(0, 0), Rgba::BLACK);
        document.set_pixel(PixelPos::new(0, 0), Rgba::WHITE);
        document.end_edit();
        document.undo();
        assert_eq!(pixel(&document, 0, 0), Rgba::TRANSPARENT);
        document.redo();
        assert_eq!(pixel(&document, 0, 0), Rgba::WHITE);
    }

    #[test]
    fn new_edit_clears_redo() {
        let mut document = Document::new(2, 2);
        paint(&mut document, &[(0, 0)], Rgba::BLACK);
        document.undo();
        paint(&mut document, &[(1, 1)], Rgba::BLACK);
        assert!(!document.redo());
    }

    #[test]
    fn edit_that_changes_nothing_is_not_recorded() {
        let mut document = Document::new(2, 2);
        document.begin_edit();
        document.set_pixel(PixelPos::new(0, 0), Rgba::BLACK);
        document.set_pixel(PixelPos::new(0, 0), Rgba::TRANSPARENT);
        assert!(!document.end_edit());
        assert!(!document.can_undo());
    }

    #[test]
    fn undo_is_blocked_while_editing() {
        let mut document = Document::new(2, 2);
        paint(&mut document, &[(0, 0)], Rgba::BLACK);
        document.begin_edit();
        assert!(!document.undo());
        document.end_edit();
        assert!(document.undo());
    }

    #[test]
    fn modified_tracks_save_point_through_undo() {
        let mut document = Document::new(2, 2);
        assert!(!document.is_modified());
        paint(&mut document, &[(0, 0)], Rgba::BLACK);
        assert!(document.is_modified());
        document.mark_saved();
        assert!(!document.is_modified());
        document.undo();
        assert!(document.is_modified());
        document.redo();
        assert!(!document.is_modified());
    }
}
