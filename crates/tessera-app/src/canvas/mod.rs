//! 캔버스 배치 계산과 렌더링.

mod compare;
mod layout;
mod tile_renderer;

use gpui::{Hsla, Window, fill, hsla};
use tessera_core::{Document, PixelRect};

pub use layout::{CanvasLayout, Viewport};

use compare::RawImageRenderer;
use tile_renderer::TileRenderer;

/// 픽셀 격자를 그리기 시작하는 확대 단계(장치 픽셀). 이보다 작으면 격자가 그림을 덮는다.
const GRID_MIN_ZOOM: u32 = 4;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum RenderMode {
    /// 장치 픽셀 크기로 키운 타일 이미지. 기본값.
    ScaledTiles,
    /// 가로로 합친 quad. 비교용.
    Quads,
    /// 캔버스 크기 이미지를 늘려 그림. 흐려지는지 확인하는 비교용.
    RawImage,
}

impl RenderMode {
    pub fn next(self) -> Self {
        match self {
            Self::ScaledTiles => Self::Quads,
            Self::Quads => Self::RawImage,
            Self::RawImage => Self::ScaledTiles,
        }
    }

    pub fn label(self) -> &'static str {
        match self {
            Self::ScaledTiles => "Scaled tiles",
            Self::Quads => "Quads",
            Self::RawImage => "Raw image (blur test)",
        }
    }
}

/// 한 번 그린 결과. 상태 표시줄의 성능 정보에 쓴다.
#[derive(Clone, Copy, Debug, Default)]
pub struct PaintReport {
    /// 새로 만든 이미지 수(타일 방식) 또는 그린 quad 수(quad 방식).
    pub work_items: u32,
}

#[derive(Default)]
pub struct CanvasRenderer {
    tiles: TileRenderer,
    raw: RawImageRenderer,
    active: Option<RenderMode>,
}

impl CanvasRenderer {
    pub fn paint(
        &mut self,
        document: &mut Document,
        mode: RenderMode,
        show_grid: bool,
        layout: &CanvasLayout,
        window: &mut Window,
    ) -> PaintReport {
        if self.active != Some(mode) {
            self.tiles.clear(window);
            self.raw.invalidate(window);
            self.active = Some(mode);
        }
        if let Some(dirty) = document.take_dirty() {
            self.tiles.invalidate(dirty, window);
            self.raw.invalidate(window);
        }

        let image = document.image();
        let work_items = match mode {
            RenderMode::ScaledTiles => self.tiles.paint(image, layout, window),
            RenderMode::Quads => compare::paint_quads(image, layout, window),
            RenderMode::RawImage => self.raw.paint(image, layout, window),
        };
        if show_grid && layout.zoom >= GRID_MIN_ZOOM {
            paint_pixel_grid(layout, window);
        }
        PaintReport { work_items }
    }
}

fn grid_color() -> Hsla {
    hsla(0.0, 0.0, 0.1, 0.35)
}

/// 보이는 범위의 픽셀 경계마다 장치 픽셀 1개 두께의 선을 그린다.
fn paint_pixel_grid(layout: &CanvasLayout, window: &mut Window) {
    let Some(visible) = layout.visible_pixels() else {
        return;
    };
    let one_device_px = gpui::px(1.0 / layout.scale);
    let full = layout.rect_bounds(visible);
    for x in visible.x..=visible.right() {
        let mut bounds = layout.rect_bounds(PixelRect::new(x, visible.y, 1, visible.height));
        bounds.size.width = one_device_px;
        bounds.size.height = full.size.height;
        window.paint_quad(fill(bounds, grid_color()));
    }
    for y in visible.y..=visible.bottom() {
        let mut bounds = layout.rect_bounds(PixelRect::new(visible.x, y, visible.width, 1));
        bounds.size.height = one_device_px;
        bounds.size.width = full.size.width;
        window.paint_quad(fill(bounds, grid_color()));
    }
}
