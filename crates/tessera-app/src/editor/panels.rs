//! 툴바, 왼쪽 색 패널, 상태 막대.

use gpui::{
    ClickEvent, Context, ElementId, MouseButton, MouseDownEvent, SharedString, Window, div,
    prelude::*, px, rgb,
};
use gpui_kit::component::color_picker::ColorPicker;
use tessera_core::Rgba;

use super::{ColorSlot, Editor, EditorTool, PALETTE};
use crate::theme;

impl Editor {
    pub(super) fn toolbar(&self, cx: &mut Context<Self>) -> impl IntoElement {
        let (can_undo, can_redo) = {
            let document = self.document.borrow();
            (document.can_undo(), document.can_redo())
        };
        let zoom_label = format!("{}x", self.viewport.zoom());
        div()
            .flex()
            .items_center()
            .gap_1()
            .px_2()
            .h(px(36.0))
            .bg(rgb(theme::PANEL))
            .border_b_1()
            .border_color(rgb(theme::BORDER))
            .child(button("file-new", "New", cx, |this, window, cx| {
                this.show_new_sprite_dialog(window, cx)
            }))
            .child(button("file-open", "Open", cx, |this, window, cx| {
                this.open(window, cx)
            }))
            .child(button("file-save", "Save", cx, |this, window, cx| {
                this.save(window, cx)
            }))
            .child(separator())
            .child(self.tool_button(EditorTool::Pencil, "B", cx))
            .child(self.tool_button(EditorTool::Eraser, "E", cx))
            .child(self.tool_button(EditorTool::Eyedropper, "I", cx))
            .child(separator())
            .child(button("undo", "Undo", cx, |this, _, cx| this.undo(cx)).dimmed(!can_undo))
            .child(button("redo", "Redo", cx, |this, _, cx| this.redo(cx)).dimmed(!can_redo))
            .child(separator())
            .child(
                button("grid", "Grid", cx, |this, _, cx| {
                    this.show_grid = !this.show_grid;
                    cx.notify();
                })
                .active(self.show_grid),
            )
            .child(button("zoom-out", "-", cx, |this, _, cx| {
                this.zoom_at_center(-1);
                cx.notify();
            }))
            .child(
                div()
                    .w(px(40.0))
                    .flex()
                    .justify_center()
                    .text_color(rgb(theme::TEXT))
                    .child(zoom_label),
            )
            .child(button("zoom-in", "+", cx, |this, _, cx| {
                this.zoom_at_center(1);
                cx.notify();
            }))
            .child(button("zoom-fit", "Fit", cx, |this, _, cx| {
                this.fit_to_area();
                cx.notify();
            }))
            .child(separator())
            // 측정용 기능. 단축키 없이 버튼과 `--bench`로만 쓴다.
            .child(button(
                "render-mode",
                format!("Render: {}", self.mode.label()),
                cx,
                |this, _, cx| this.set_mode(this.mode.next(), cx),
            ))
            .child(
                button("stress", "Stress", cx, |this, _, cx| this.toggle_stress(cx))
                    .active(self.stress.is_some()),
            )
    }

    fn tool_button(
        &self,
        tool: EditorTool,
        key: &'static str,
        cx: &mut Context<Self>,
    ) -> ToolbarButton {
        button(
            SharedString::from(format!("tool-{}", tool.label())),
            format!("{} ({key})", tool.label()),
            cx,
            move |this, _, cx| {
                this.tool = tool;
                cx.notify();
            },
        )
        .active(self.tool == tool)
    }

    pub(super) fn palette(&self, cx: &mut Context<Self>) -> impl IntoElement {
        let mut grid = div().flex().flex_wrap().gap_1().w(px(56.0));
        for (index, &hex) in PALETTE.iter().enumerate() {
            let color = Rgba::from_rgb_hex(hex);
            let border = if color == self.foreground {
                theme::ACCENT
            } else if color == self.background {
                theme::TEXT_DIM
            } else {
                theme::PANEL
            };
            grid = grid.child(
                div()
                    .id(("swatch", index))
                    .size(px(24.0))
                    .bg(rgb(hex))
                    .border_2()
                    .border_color(rgb(border))
                    .on_mouse_down(
                        MouseButton::Left,
                        cx.listener(move |this, _: &MouseDownEvent, window, cx| {
                            this.set_color(ColorSlot::Foreground, color, window, cx);
                            cx.notify();
                        }),
                    )
                    .on_mouse_down(
                        MouseButton::Right,
                        cx.listener(move |this, _: &MouseDownEvent, window, cx| {
                            this.set_color(ColorSlot::Background, color, window, cx);
                            cx.notify();
                        }),
                    ),
            );
        }
        div()
            .flex()
            .flex_col()
            .items_center()
            .gap_2()
            .p_2()
            .bg(rgb(theme::PANEL))
            .border_r_1()
            .border_color(rgb(theme::BORDER))
            .child(color_well("FG", &self.foreground_picker))
            .child(color_well("BG", &self.background_picker))
            .child(grid)
    }

    pub(super) fn status_bar(&self, window: &Window) -> impl IntoElement {
        let summary = self.stats.borrow().summary();
        let document = self.document.borrow();
        let cursor = self
            .hover
            .map(|pos| format!("{}, {}", pos.x, pos.y))
            .unwrap_or_else(|| "-".into());
        let text = format!(
            "{}×{}  |  {}  |  cursor {}  |  zoom {}x (scale {:.2})  |  {:.0} fps, worst {:.1} ms  |  paint {:.2} ms avg, {:.2} ms worst",
            document.width(),
            document.height(),
            self.tool.label(),
            cursor,
            self.viewport.zoom(),
            window.scale_factor(),
            summary.fps,
            summary.worst_interval_ms,
            summary.avg_paint_ms,
            summary.worst_paint_ms,
        );
        div()
            .flex()
            .items_center()
            .px_2()
            .h(px(26.0))
            .text_size(px(12.0))
            .bg(rgb(theme::PANEL))
            .border_t_1()
            .border_color(rgb(theme::BORDER))
            .text_color(rgb(theme::TEXT_DIM))
            .child(text)
    }
}

fn color_well(
    label: &'static str,
    picker: &gpui::Entity<gpui_kit::component::color_picker::ColorPickerState>,
) -> impl IntoElement {
    div()
        .flex()
        .flex_col()
        .items_center()
        .text_size(px(11.0))
        .text_color(rgb(theme::TEXT_DIM))
        .child(label)
        .child(ColorPicker::new(picker).accessibility_label(label))
}

fn separator() -> impl IntoElement {
    div().w(px(1.0)).h(px(20.0)).mx_1().bg(rgb(theme::BORDER))
}

type ClickListener = Box<dyn Fn(&ClickEvent, &mut Window, &mut gpui::App)>;

/// 툴바 글자 버튼.
#[derive(IntoElement)]
struct ToolbarButton {
    id: SharedString,
    label: SharedString,
    active: bool,
    dimmed: bool,
    listener: ClickListener,
}

impl ToolbarButton {
    fn active(mut self, active: bool) -> Self {
        self.active = active;
        self
    }

    /// 지금 눌러도 아무 일이 없는 버튼(되돌릴 것이 없는 실행 취소 등)을 흐리게 그린다.
    fn dimmed(mut self, dimmed: bool) -> Self {
        self.dimmed = dimmed;
        self
    }
}

impl RenderOnce for ToolbarButton {
    fn render(self, _: &mut Window, _: &mut gpui::App) -> impl IntoElement {
        let text = if self.active {
            theme::TEXT
        } else if self.dimmed {
            theme::TEXT_DISABLED
        } else {
            theme::TEXT_DIM
        };
        let listener = self.listener;
        div()
            .id(ElementId::Name(self.id))
            .px_2()
            .py_1()
            .rounded_sm()
            .text_color(rgb(text))
            .when(self.active, |this| this.bg(rgb(theme::ACCENT_BG)))
            .hover(|this| this.bg(rgb(theme::HOVER)))
            .child(self.label)
            .on_click(move |event, window, cx| listener(event, window, cx))
    }
}

fn button(
    id: impl Into<SharedString>,
    label: impl Into<SharedString>,
    cx: &mut Context<Editor>,
    on_click: impl Fn(&mut Editor, &mut Window, &mut Context<Editor>) + 'static,
) -> ToolbarButton {
    let listener = cx.listener(move |this, _: &ClickEvent, window, cx| on_click(this, window, cx));
    ToolbarButton {
        id: id.into(),
        label: label.into(),
        active: false,
        dimmed: false,
        listener: Box::new(listener),
    }
}
