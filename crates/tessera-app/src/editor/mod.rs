//! 편집기 화면. 입력은 `input`, 파일 작업은 `files`, 툴바·팔레트·상태 막대는 `panels`에 둔다.

mod files;
mod input;
mod panels;

use std::cell::{Cell, RefCell};
use std::path::PathBuf;
use std::rc::Rc;
use std::time::Instant;

use gpui::{
    App, Context, CursorStyle, Entity, FocusHandle, Hsla, MouseButton, Pixels, Point, Render,
    Subscription, Window, canvas, div, prelude::*, px, rgb,
};
use gpui_kit::component::color_picker::{ColorPickerEvent, ColorPickerState};
use tessera_core::{Document, PixelPos, Rgba, Stroke, Tool};

use crate::canvas::{CanvasLayout, CanvasRenderer, RenderMode, Viewport};
use crate::stats::FrameStats;
use crate::stress::{BenchPlan, StressDriver, fill_noise};
use crate::theme;

/// 임시 팔레트. 팔레트 편집은 3단계에서 한다.
const PALETTE: &[u32] = &[
    0x000000, 0x1D2B53, 0x7E2553, 0x008751, 0xAB5236, 0x5F574F, 0xC2C3C7, 0xFFF1E8, 0xFF004D,
    0xFFA300, 0xFFEC27, 0x00E436, 0x29ADFF, 0x83769C, 0xFF77A8, 0xFFCCAA,
];
const DEFAULT_FOREGROUND: Rgba = Rgba::BLACK;
const DEFAULT_BACKGROUND: Rgba = Rgba::WHITE;

/// 실행 인자로 정하는 시작 상태.
pub struct EditorOptions {
    pub canvas_size: u32,
    pub zoom: u32,
    pub bench: Option<BenchPlan>,
    /// 시작할 때 캔버스를 노이즈로 채운다. 성능 측정용.
    pub noise: bool,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum EditorTool {
    Pencil,
    Eraser,
    Eyedropper,
}

impl EditorTool {
    /// 문서를 칠하는 도구면 core 도구를 돌려준다.
    fn paint_tool(self) -> Option<Tool> {
        match self {
            Self::Pencil => Some(Tool::Pencil),
            Self::Eraser => Some(Tool::Eraser),
            Self::Eyedropper => None,
        }
    }

    fn label(self) -> &'static str {
        match self {
            Self::Pencil => "Pencil",
            Self::Eraser => "Eraser",
            Self::Eyedropper => "Eyedropper",
        }
    }
}

/// 전경색·배경색. Aseprite처럼 왼쪽 버튼은 전경색, 오른쪽 버튼은 배경색을 쓴다.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum ColorSlot {
    Foreground,
    Background,
}

impl ColorSlot {
    fn for_button(button: MouseButton) -> Option<Self> {
        match button {
            MouseButton::Left => Some(Self::Foreground),
            MouseButton::Right => Some(Self::Background),
            _ => None,
        }
    }
}

/// 마우스를 누른 채 진행 중인 조작.
enum Drag {
    Paint {
        stroke: Stroke,
        button: MouseButton,
    },
    Pick {
        slot: ColorSlot,
        button: MouseButton,
    },
    Pan {
        anchor: Point<Pixels>,
        button: MouseButton,
    },
}

impl Drag {
    fn button(&self) -> MouseButton {
        match self {
            Self::Paint { button, .. } | Self::Pick { button, .. } | Self::Pan { button, .. } => {
                *button
            }
        }
    }
}

pub struct Editor {
    document: Rc<RefCell<Document>>,
    /// 문서 파일 위치. 아직 저장하지 않았으면 `None`.
    path: Option<PathBuf>,
    renderer: Rc<RefCell<CanvasRenderer>>,
    stats: Rc<RefCell<FrameStats>>,
    /// 마지막으로 그린 배치. 마우스 좌표를 캔버스 좌표로 바꿀 때 쓴다.
    layout: Rc<Cell<Option<CanvasLayout>>>,
    viewport: Viewport,
    mode: RenderMode,
    show_grid: bool,
    tool: EditorTool,
    foreground: Rgba,
    background: Rgba,
    foreground_picker: Entity<ColorPickerState>,
    background_picker: Entity<ColorPickerState>,
    drag: Option<Drag>,
    /// 마지막 획이 끝난 점. Shift+클릭 직선의 시작점이다.
    last_point: Option<PixelPos>,
    /// Space를 누르고 있으면 왼쪽 드래그가 화면 이동이 된다.
    space_held: bool,
    hover: Option<PixelPos>,
    stress: Option<StressDriver>,
    bench: Option<BenchPlan>,
    focus: FocusHandle,
    window_title: String,
    /// 저장 여부를 이미 물어 창을 닫기로 했다.
    close_confirmed: bool,
    _subscriptions: Vec<Subscription>,
}

impl Editor {
    pub fn new(options: EditorOptions, window: &mut Window, cx: &mut Context<Self>) -> Self {
        let focus = cx.focus_handle();
        window.focus(&focus, cx);
        let bench_running = options.bench.is_some();
        let mut document = Document::new(options.canvas_size, options.canvas_size);
        if options.noise {
            fill_noise(&mut document, &palette_colors());
        }

        let foreground_picker = new_color_picker(DEFAULT_FOREGROUND, window, cx);
        let background_picker = new_color_picker(DEFAULT_BACKGROUND, window, cx);
        let subscriptions = vec![
            subscribe_picker(&foreground_picker, ColorSlot::Foreground, window, cx),
            subscribe_picker(&background_picker, ColorSlot::Background, window, cx),
        ];

        let editor = cx.weak_entity();
        window.on_window_should_close(cx, move |window, cx| {
            editor
                .update(cx, |editor, cx| editor.should_close(window, cx))
                .unwrap_or(true)
        });

        Self {
            document: Rc::new(RefCell::new(document)),
            path: None,
            renderer: Rc::default(),
            stats: Rc::default(),
            layout: Rc::default(),
            viewport: Viewport::new(options.zoom),
            mode: RenderMode::ScaledTiles,
            show_grid: true,
            tool: EditorTool::Pencil,
            foreground: DEFAULT_FOREGROUND,
            background: DEFAULT_BACKGROUND,
            foreground_picker,
            background_picker,
            drag: None,
            last_point: None,
            space_held: false,
            hover: None,
            stress: bench_running.then(stress_driver),
            bench: options.bench,
            focus,
            window_title: String::new(),
            close_confirmed: false,
            _subscriptions: subscriptions,
        }
    }

    /// 문서를 통째로 바꾼다. 새로 만들기와 열기가 쓴다.
    fn replace_document(
        &mut self,
        document: Document,
        path: Option<PathBuf>,
        cx: &mut Context<Self>,
    ) {
        if let Some(mut driver) = self.stress.take() {
            driver.finish(&mut self.document.borrow_mut());
        }
        self.drag = None;
        self.last_point = None;
        self.hover = None;
        *self.document.borrow_mut() = document;
        self.path = path;
        // 문서가 통째로 바뀌었으므로 렌더러 캐시를 모두 버린다.
        *self.renderer.borrow_mut() = CanvasRenderer::default();
        self.fit_to_area();
        self.stats.borrow_mut().reset();
        cx.notify();
    }

    fn fit_to_area(&mut self) {
        if let Some(previous) = self.layout.get() {
            let size = {
                let document = self.document.borrow();
                (document.width(), document.height())
            };
            let layout = self.viewport.layout(previous.area, previous.scale, size);
            self.viewport.fit(&layout);
        }
    }

    fn color(&self, slot: ColorSlot) -> Rgba {
        match slot {
            ColorSlot::Foreground => self.foreground,
            ColorSlot::Background => self.background,
        }
    }

    /// 색을 바꾸고 색 선택기에도 반영한다.
    fn set_color(&mut self, slot: ColorSlot, color: Rgba, window: &mut Window, cx: &mut App) {
        let picker = match slot {
            ColorSlot::Foreground => {
                self.foreground = color;
                &self.foreground_picker
            }
            ColorSlot::Background => {
                self.background = color;
                &self.background_picker
            }
        };
        picker.update(cx, |state, cx| state.set_value(to_hsla(color), window, cx));
    }

    fn on_picker_change(
        &mut self,
        slot: ColorSlot,
        event: &ColorPickerEvent,
        cx: &mut Context<Self>,
    ) {
        let ColorPickerEvent::Change(Some(value)) = event else {
            return;
        };
        let color = from_hsla(*value);
        match slot {
            ColorSlot::Foreground => self.foreground = color,
            ColorSlot::Background => self.background = color,
        }
        cx.notify();
    }

    fn set_mode(&mut self, mode: RenderMode, cx: &mut Context<Self>) {
        self.mode = mode;
        self.stats.borrow_mut().reset();
        cx.notify();
    }

    fn toggle_stress(&mut self, cx: &mut Context<Self>) {
        match self.stress.take() {
            Some(mut driver) => driver.finish(&mut self.document.borrow_mut()),
            None => self.stress = Some(stress_driver()),
        }
        self.stats.borrow_mut().reset();
        cx.notify();
    }

    /// 자동 획과 `--bench` 진행. 진행 중이면 다음 프레임을 요청한다.
    fn advance_stress(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let Some(driver) = &mut self.stress else {
            return;
        };
        driver.step(&mut self.document.borrow_mut());

        if let Some(bench) = &mut self.bench {
            let started = *bench.phase_started.get_or_insert_with(Instant::now);
            if started.elapsed() >= bench.phase_length {
                let summary = self.stats.borrow().summary();
                let document = self.document.borrow();
                println!(
                    "bench canvas={}x{} zoom={} scale={} mode={:?}: fps={:.1} worst_interval={:.1}ms paint_avg={:.2}ms paint_worst={:.2}ms work_avg={:.1}",
                    document.width(),
                    document.height(),
                    self.viewport.zoom(),
                    window.scale_factor(),
                    self.mode,
                    summary.fps,
                    summary.worst_interval_ms,
                    summary.avg_paint_ms,
                    summary.worst_paint_ms,
                    summary.avg_work_items,
                );
                drop(document);
                let next = self.mode.next();
                if next == RenderMode::ScaledTiles {
                    cx.quit();
                    return;
                }
                bench.phase_started = Some(Instant::now());
                self.set_mode(next, cx);
            }
        }
        window.request_animation_frame();
    }

    fn update_window_title(&mut self, window: &mut Window) {
        let app = if cfg!(debug_assertions) {
            "tessera (dev)"
        } else {
            "tessera"
        };
        let modified = if self.document.borrow().is_modified() {
            "*"
        } else {
            ""
        };
        let title = format!("{}{modified} - {app}", self.display_name());
        if title != self.window_title {
            window.set_window_title(&title);
            self.window_title = title;
        }
    }

    fn display_name(&self) -> String {
        self.path
            .as_deref()
            .and_then(|path| path.file_name())
            .map(|name| name.to_string_lossy().into_owned())
            .unwrap_or_else(|| "Untitled".into())
    }

    fn canvas_cursor(&self) -> CursorStyle {
        match &self.drag {
            Some(Drag::Pan { .. }) => CursorStyle::ClosedHand,
            _ if self.space_held => CursorStyle::OpenHand,
            _ => CursorStyle::Crosshair,
        }
    }

    fn canvas_area(&self, cx: &mut Context<Self>) -> impl IntoElement {
        let document = self.document.clone();
        let paint_document = self.document.clone();
        let renderer = self.renderer.clone();
        let stats = self.stats.clone();
        let layout_cell = self.layout.clone();
        let viewport = self.viewport;
        let mode = self.mode;
        let show_grid = self.show_grid;

        let mut area = div()
            .id("canvas-area")
            .flex_1()
            .size_full()
            .overflow_hidden()
            .bg(rgb(theme::CANVAS_BACKDROP))
            .cursor(self.canvas_cursor())
            .child(
                canvas(
                    move |bounds, window, _| {
                        let document = document.borrow();
                        let size = (document.width(), document.height());
                        let layout = viewport.layout(bounds, window.scale_factor(), size);
                        layout_cell.set(Some(layout));
                        layout
                    },
                    move |_, layout, window, _: &mut App| {
                        let started = Instant::now();
                        let report = renderer.borrow_mut().paint(
                            &mut paint_document.borrow_mut(),
                            mode,
                            show_grid,
                            &layout,
                            window,
                        );
                        stats.borrow_mut().record(started, report.work_items);
                    },
                )
                .size_full(),
            )
            .on_mouse_move(cx.listener(Self::on_mouse_move))
            .on_scroll(cx.listener(Self::on_scroll));
        for button in [MouseButton::Left, MouseButton::Right, MouseButton::Middle] {
            area = area
                .on_mouse_down(button, cx.listener(Self::on_mouse_down))
                .on_mouse_up(button, cx.listener(Self::on_mouse_up))
                .on_mouse_up_out(button, cx.listener(Self::on_mouse_up));
        }
        area
    }
}

impl Render for Editor {
    fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        self.advance_stress(window, cx);
        self.update_window_title(window);
        div()
            .track_focus(&self.focus)
            .on_key_down(cx.listener(Self::on_key_down))
            .on_key_up(cx.listener(Self::on_key_up))
            .size_full()
            .flex()
            .flex_col()
            .bg(rgb(theme::BACKGROUND))
            .text_color(rgb(theme::TEXT))
            .text_size(px(13.0))
            .child(self.toolbar(cx))
            .child(
                div()
                    .flex()
                    .flex_1()
                    .min_h_0()
                    .child(self.palette(cx))
                    .child(self.canvas_area(cx)),
            )
            .child(self.status_bar(window))
    }
}

fn new_color_picker(
    color: Rgba,
    window: &mut Window,
    cx: &mut Context<Editor>,
) -> Entity<ColorPickerState> {
    let picker = cx.new(|cx| ColorPickerState::new(window, cx));
    picker.update(cx, |state, cx| state.set_value(to_hsla(color), window, cx));
    picker
}

fn subscribe_picker(
    picker: &Entity<ColorPickerState>,
    slot: ColorSlot,
    window: &Window,
    cx: &mut Context<Editor>,
) -> Subscription {
    cx.subscribe_in(picker, window, move |editor, _, event, _, cx| {
        editor.on_picker_change(slot, event, cx)
    })
}

fn to_hsla(color: Rgba) -> Hsla {
    gpui::Rgba {
        r: f32::from(color.r) / 255.0,
        g: f32::from(color.g) / 255.0,
        b: f32::from(color.b) / 255.0,
        a: f32::from(color.a) / 255.0,
    }
    .into()
}

fn from_hsla(color: Hsla) -> Rgba {
    let channel = |value: f32| (value.clamp(0.0, 1.0) * 255.0).round() as u8;
    let rgba = color.to_rgb();
    Rgba::new(
        channel(rgba.r),
        channel(rgba.g),
        channel(rgba.b),
        channel(rgba.a),
    )
}

fn palette_colors() -> Vec<Rgba> {
    PALETTE.iter().map(|&hex| Rgba::from_rgb_hex(hex)).collect()
}

fn stress_driver() -> StressDriver {
    StressDriver::new(palette_colors())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn hsla_round_trip_keeps_palette_colors() {
        for color in palette_colors() {
            assert_eq!(from_hsla(to_hsla(color)), color);
        }
        let translucent = Rgba::new(12, 200, 99, 128);
        assert_eq!(from_hsla(to_hsla(translucent)), translucent);
    }
}
