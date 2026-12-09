//! 키보드·마우스 입력. 단축키는 `docs/aseprite-behavior.md`에 맞춘다.

use gpui::{
    Context, KeyDownEvent, KeyUpEvent, MouseButton, MouseDownEvent, MouseMoveEvent, MouseUpEvent,
    ScrollEvent, Window, px,
};
use tessera_core::{PixelPos, Stroke};

use super::{ColorSlot, Drag, Editor, EditorTool};

/// 숫자 키 1~6이 고르는 확대 단계(캔버스 픽셀당 장치 픽셀). Aseprite의 100~3200%에 해당한다.
const NUMBER_KEY_ZOOMS: [u32; 6] = [1, 2, 4, 8, 16, 32];

impl Editor {
    pub(super) fn on_key_down(
        &mut self,
        event: &KeyDownEvent,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        // 색 선택기의 16진 입력란처럼 자식에 초점이 있으면 그 입력으로 둔다.
        if !self.focus.is_focused(window) {
            return;
        }
        let keystroke = &event.keystroke;
        let modifiers = keystroke.modifiers;
        let key = keystroke.key.as_str();

        if modifiers.control && !modifiers.alt {
            match (key, modifiers.shift) {
                ("z", false) => self.undo(cx),
                ("z", true) | ("y", false) => self.redo(cx),
                ("=" | "+", _) => self.zoom_at_center(1),
                ("-", false) => self.zoom_at_center(-1),
                ("0", false) => self.fit_to_area(),
                // Windows에서는 Shift로 바뀐 글자(`"`)가 shift 없이 온다.
                ("'", true) | ("\"", _) => self.show_grid = !self.show_grid,
                // 파일 명령은 키를 누르고 있을 때 반복하지 않고, 획 도중에는 받지 않는다.
                _ if event.is_held || self.drag.is_some() => return,
                ("n", false) => return self.show_new_sprite_dialog(window, cx),
                ("o", false) => return self.open(window, cx),
                ("s", false) => return self.save(window, cx),
                ("s", true) => return self.save_as(window, cx),
                _ => return,
            }
        } else if !modifiers.modified() {
            match key {
                "space" => self.space_held = true,
                "b" => self.tool = EditorTool::Pencil,
                "e" => self.tool = EditorTool::Eraser,
                "i" => self.tool = EditorTool::Eyedropper,
                _ => {
                    let Some(zoom) = number_key_zoom(key) else {
                        return;
                    };
                    if let Some(layout) = self.layout.get() {
                        self.viewport.set_zoom(zoom, layout.area.center(), &layout);
                    }
                }
            }
        } else {
            return;
        }
        cx.notify();
    }

    pub(super) fn on_key_up(&mut self, event: &KeyUpEvent, _: &mut Window, cx: &mut Context<Self>) {
        if event.keystroke.key == "space" && self.space_held {
            self.space_held = false;
            cx.notify();
        }
    }

    pub(super) fn undo(&mut self, cx: &mut Context<Self>) {
        if self.document.borrow_mut().undo() {
            cx.notify();
        }
    }

    pub(super) fn redo(&mut self, cx: &mut Context<Self>) {
        if self.document.borrow_mut().redo() {
            cx.notify();
        }
    }

    pub(super) fn zoom_at_center(&mut self, steps: i32) {
        if let Some(layout) = self.layout.get() {
            self.viewport
                .step_zoom(steps, layout.area.center(), &layout);
        }
    }

    pub(super) fn on_mouse_down(
        &mut self,
        event: &MouseDownEvent,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        // 색 선택기 등에서 돌아오면 단축키가 다시 캔버스로 오게 한다.
        window.focus(&self.focus, cx);
        if self.drag.is_some() {
            return;
        }
        let Some(layout) = self.layout.get() else {
            return;
        };
        let button = event.button;
        let pos = layout.pixel_at(event.position);

        let drag =
            if button == MouseButton::Middle || (button == MouseButton::Left && self.space_held) {
                Drag::Pan {
                    anchor: event.position,
                    button,
                }
            } else if let Some(slot) = ColorSlot::for_button(button) {
                match self.tool.paint_tool().filter(|_| !event.modifiers.alt) {
                    // Aseprite처럼 Alt를 누르고 있는 동안은 스포이트.
                    None => {
                        self.pick(pos, slot, window, cx);
                        Drag::Pick { slot, button }
                    }
                    Some(tool) => {
                        let color = self.color(slot);
                        let from = self.last_point.filter(|_| event.modifiers.shift);
                        let document = &mut self.document.borrow_mut();
                        let stroke = match from {
                            Some(from) => Stroke::begin_line(document, tool, color, from, pos),
                            None => Stroke::begin(document, tool, color, pos),
                        };
                        Drag::Paint { stroke, button }
                    }
                }
            } else {
                return;
            };
        self.drag = Some(drag);
        cx.notify();
    }

    pub(super) fn on_mouse_move(
        &mut self,
        event: &MouseMoveEvent,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        let Some(layout) = self.layout.get() else {
            return;
        };
        let pos = layout.pixel_at(event.position);
        let mut changed = false;

        // 버튼을 뗀 이벤트를 놓쳤으면(창 밖에서 뗀 경우 등) 여기서 끝낸다.
        if self
            .drag
            .as_ref()
            .is_some_and(|drag| event.pressed_button != Some(drag.button()))
        {
            self.finish_drag();
            changed = true;
        }
        let mut pick = None;
        match &mut self.drag {
            Some(Drag::Pan { anchor, .. }) => {
                self.viewport
                    .pan_by(event.position - *anchor, window.scale_factor());
                *anchor = event.position;
                changed = true;
            }
            Some(Drag::Paint { stroke, .. }) => {
                stroke.move_to(&mut self.document.borrow_mut(), pos);
                changed = true;
            }
            Some(Drag::Pick { slot, .. }) => pick = Some(*slot),
            None => {}
        }
        if let Some(slot) = pick {
            changed |= self.pick(pos, slot, window, cx);
        }

        let hover = self.document.borrow().image().contains(pos).then_some(pos);
        if hover != self.hover {
            self.hover = hover;
            changed = true;
        }
        if changed {
            cx.notify();
        }
    }

    pub(super) fn on_mouse_up(
        &mut self,
        event: &MouseUpEvent,
        _: &mut Window,
        cx: &mut Context<Self>,
    ) {
        if self
            .drag
            .as_ref()
            .is_some_and(|drag| drag.button() == event.button)
        {
            self.finish_drag();
            cx.notify();
        }
    }

    pub(super) fn on_scroll(
        &mut self,
        event: &ScrollEvent,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        let Some(layout) = self.layout.get() else {
            return;
        };
        let delta = event.delta.pixel_delta(window.line_height()).y;
        if delta == px(0.0) {
            return;
        }
        let steps = if delta > px(0.0) { 1 } else { -1 };
        self.viewport.step_zoom(steps, event.position, &layout);
        cx.notify();
    }

    /// 진행 중인 조작을 끝낸다. 획이면 실행 취소 기록에 남긴다.
    fn finish_drag(&mut self) {
        if let Some(Drag::Paint { stroke, .. }) = self.drag.take() {
            self.last_point = Some(stroke.last());
            stroke.finish(&mut self.document.borrow_mut());
        }
    }

    /// 캔버스 픽셀의 색을 집는다. 투명한 픽셀은 건너뛴다. 색이 바뀌었으면 `true`.
    fn pick(
        &mut self,
        pos: PixelPos,
        slot: ColorSlot,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) -> bool {
        let picked = self
            .document
            .borrow()
            .image()
            .get(pos)
            .filter(|color| color.a > 0);
        match picked {
            Some(color) if color != self.color(slot) => {
                self.set_color(slot, color, window, cx);
                true
            }
            _ => false,
        }
    }
}

fn number_key_zoom(key: &str) -> Option<u32> {
    let digit: usize = key.parse().ok()?;
    NUMBER_KEY_ZOOMS.get(digit.checked_sub(1)?).copied()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn number_keys_map_to_aseprite_zoom_steps() {
        assert_eq!(number_key_zoom("1"), Some(1));
        assert_eq!(number_key_zoom("6"), Some(32));
        assert_eq!(number_key_zoom("0"), None);
        assert_eq!(number_key_zoom("7"), None);
        assert_eq!(number_key_zoom("a"), None);
    }
}
