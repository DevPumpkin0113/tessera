use gpui::{Bounds, Pixels, Point, point, px, size};
use tessera_core::{PixelPos, PixelRect};

/// 확대 단계. 값은 캔버스 픽셀 하나가 차지하는 **장치 픽셀** 수다.
/// 논리 픽셀 기준으로 잡으면 화면 배율이 125%·150%일 때 픽셀 크기가 정수가 아니게 된다.
pub const ZOOM_LEVELS: &[u32] = &[1, 2, 3, 4, 5, 6, 8, 10, 12, 16, 20, 24, 32, 40, 48, 64];

/// 사용자가 조작하는 보기 상태(확대 단계, 이동량).
#[derive(Clone, Copy, Debug)]
pub struct Viewport {
    zoom_index: usize,
    /// 캔버스가 영역 가운데 놓인 위치에서 옮긴 양. 장치 픽셀 단위.
    pan: (f32, f32),
}

impl Viewport {
    pub fn new(zoom: u32) -> Self {
        Self {
            zoom_index: closest_zoom_index(zoom),
            pan: (0.0, 0.0),
        }
    }

    pub fn zoom(&self) -> u32 {
        ZOOM_LEVELS[self.zoom_index]
    }

    pub fn pan_by(&mut self, delta: Point<Pixels>, scale: f32) {
        self.pan.0 += delta.x.as_f32() * scale;
        self.pan.1 += delta.y.as_f32() * scale;
    }

    /// 한 단계 확대·축소한다. `anchor` 아래의 캔버스 지점이 그대로 있도록 이동량을 맞춘다.
    pub fn step_zoom(&mut self, steps: i32, anchor: Point<Pixels>, layout: &CanvasLayout) {
        let next = (self.zoom_index as i32 + steps).clamp(0, ZOOM_LEVELS.len() as i32 - 1) as usize;
        self.zoom_to_index(next, anchor, layout);
    }

    /// 정해진 확대 단계(가장 가까운 단계)로 바꾼다. 기준점은 [`Self::step_zoom`]과 같다.
    pub fn set_zoom(&mut self, zoom: u32, anchor: Point<Pixels>, layout: &CanvasLayout) {
        self.zoom_to_index(closest_zoom_index(zoom), anchor, layout);
    }

    /// 캔버스 전체가 영역 안에 들어가는 가장 큰 확대 단계로 바꾸고 가운데에 놓는다.
    pub fn fit(&mut self, layout: &CanvasLayout) {
        let area_width = layout.area.size.width.as_f32() * layout.scale;
        let area_height = layout.area.size.height.as_f32() * layout.scale;
        let fits = |zoom: u32| {
            (layout.canvas_size.0 * zoom) as f32 <= area_width
                && (layout.canvas_size.1 * zoom) as f32 <= area_height
        };
        let index = ZOOM_LEVELS
            .iter()
            .rposition(|&zoom| fits(zoom))
            .unwrap_or(0);
        *self = Self {
            zoom_index: index,
            pan: (0.0, 0.0),
        };
    }

    fn zoom_to_index(&mut self, next: usize, anchor: Point<Pixels>, layout: &CanvasLayout) {
        if next == self.zoom_index {
            return;
        }
        let (anchor_x, anchor_y) = (
            anchor.x.as_f32() * layout.scale,
            anchor.y.as_f32() * layout.scale,
        );
        let (origin_x, origin_y) = (layout.origin.0 as f32, layout.origin.1 as f32);
        let ratio = ZOOM_LEVELS[next] as f32 / ZOOM_LEVELS[self.zoom_index] as f32;
        // 새 원점 = 기준점 - (기준점 - 옛 원점) × 배율 비. 가운데 정렬 기준은 크기에 따라 바뀌므로 그 차이도 더한다.
        let new_origin_x = anchor_x - (anchor_x - origin_x) * ratio;
        let new_origin_y = anchor_y - (anchor_y - origin_y) * ratio;
        let old_canvas_w = layout.canvas_size.0 as f32 * layout.zoom as f32;
        let old_canvas_h = layout.canvas_size.1 as f32 * layout.zoom as f32;
        let centering_shift_x = (old_canvas_w * ratio - old_canvas_w) / 2.0;
        let centering_shift_y = (old_canvas_h * ratio - old_canvas_h) / 2.0;
        self.pan.0 += new_origin_x - origin_x + centering_shift_x;
        self.pan.1 += new_origin_y - origin_y + centering_shift_y;
        self.zoom_index = next;
    }

    /// 캔버스 영역과 화면 배율로 이번 프레임의 배치를 계산한다.
    pub fn layout(
        &self,
        area: Bounds<Pixels>,
        scale: f32,
        canvas_size: (u32, u32),
    ) -> CanvasLayout {
        let zoom = self.zoom();
        let center_x = (area.origin.x.as_f32() + area.size.width.as_f32() / 2.0) * scale;
        let center_y = (area.origin.y.as_f32() + area.size.height.as_f32() / 2.0) * scale;
        let origin_x = center_x - (canvas_size.0 * zoom) as f32 / 2.0 + self.pan.0;
        let origin_y = center_y - (canvas_size.1 * zoom) as f32 / 2.0 + self.pan.1;
        CanvasLayout {
            area,
            origin: (origin_x.round() as i32, origin_y.round() as i32),
            zoom,
            scale,
            canvas_size,
        }
    }
}

fn closest_zoom_index(zoom: u32) -> usize {
    ZOOM_LEVELS
        .iter()
        .enumerate()
        .min_by_key(|(_, level)| level.abs_diff(zoom))
        .map(|(index, _)| index)
        .unwrap_or(0)
}

/// 한 프레임의 캔버스 배치. 원점과 픽셀 크기를 장치 픽셀 정수로 맞춰 둔다.
#[derive(Clone, Copy, Debug)]
pub struct CanvasLayout {
    /// 캔버스를 그릴 영역(논리 픽셀). 이 밖은 잘린다.
    pub area: Bounds<Pixels>,
    /// 캔버스 왼쪽 위 모서리의 창 기준 장치 픽셀 좌표.
    pub origin: (i32, i32),
    pub zoom: u32,
    pub scale: f32,
    pub canvas_size: (u32, u32),
}

impl CanvasLayout {
    pub fn device_to_logical(&self, x: i32, y: i32) -> Point<Pixels> {
        point(px(x as f32 / self.scale), px(y as f32 / self.scale))
    }

    /// 캔버스 픽셀 사각형이 화면에서 차지하는 논리 픽셀 영역.
    pub fn rect_bounds(&self, rect: PixelRect) -> Bounds<Pixels> {
        let zoom = self.zoom as i32;
        let left = self.origin.0 + rect.x as i32 * zoom;
        let top = self.origin.1 + rect.y as i32 * zoom;
        Bounds {
            origin: self.device_to_logical(left, top),
            size: size(
                px((rect.width * self.zoom) as f32 / self.scale),
                px((rect.height * self.zoom) as f32 / self.scale),
            ),
        }
    }

    /// 창 좌표(논리 픽셀)가 가리키는 캔버스 픽셀. 캔버스 밖이면 범위를 벗어난 값이 나온다.
    pub fn pixel_at(&self, position: Point<Pixels>) -> PixelPos {
        let x = (position.x.as_f32() * self.scale - self.origin.0 as f32) / self.zoom as f32;
        let y = (position.y.as_f32() * self.scale - self.origin.1 as f32) / self.zoom as f32;
        PixelPos::new(x.floor() as i32, y.floor() as i32)
    }

    /// 영역 안에 보이는 캔버스 픽셀 범위. 하나도 안 보이면 `None`.
    pub fn visible_pixels(&self) -> Option<PixelRect> {
        let top_left = self.pixel_at(self.area.origin);
        let bottom_right = self.pixel_at(self.area.bottom_right());
        let left = top_left.x.max(0);
        let top = top_left.y.max(0);
        let right = (bottom_right.x + 1).min(self.canvas_size.0 as i32);
        let bottom = (bottom_right.y + 1).min(self.canvas_size.1 as i32);
        (left < right && top < bottom).then(|| {
            PixelRect::new(
                left as u32,
                top as u32,
                (right - left) as u32,
                (bottom - top) as u32,
            )
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn area() -> Bounds<Pixels> {
        Bounds {
            origin: point(px(0.0), px(0.0)),
            size: size(px(400.0), px(300.0)),
        }
    }

    #[test]
    fn canvas_is_centered_on_device_pixels() {
        let layout = Viewport::new(8).layout(area(), 1.5, (32, 32));
        // 영역 중심 (300, 225) 장치 픽셀에서 캔버스 폭의 절반(128)을 뺀다.
        assert_eq!(layout.origin, (172, 97));
    }

    #[test]
    fn pixel_at_inverts_rect_bounds() {
        let layout = Viewport::new(6).layout(area(), 1.25, (32, 32));
        let bounds = layout.rect_bounds(PixelRect::pixel(5, 7));
        let inside = point(bounds.origin.x + px(0.1), bounds.origin.y + px(0.1));
        assert_eq!(layout.pixel_at(inside), PixelPos::new(5, 7));
    }

    #[test]
    fn zoom_keeps_anchor_pixel_in_place() {
        let mut viewport = Viewport::new(4);
        let before = viewport.layout(area(), 1.0, (32, 32));
        let anchor = point(px(150.0), px(120.0));
        let pixel_before = before.pixel_at(anchor);
        viewport.step_zoom(2, anchor, &before);
        let after = viewport.layout(area(), 1.0, (32, 32));
        assert_eq!(after.zoom, 6);
        assert_eq!(after.pixel_at(anchor), pixel_before);
    }

    #[test]
    fn visible_pixels_clip_to_area() {
        let layout = Viewport::new(64).layout(area(), 1.0, (32, 32));
        let visible = layout.visible_pixels().expect("canvas is visible");
        assert!(visible.width < 32 && visible.height < 32);
    }

    #[test]
    fn fit_picks_largest_zoom_that_fits() {
        let mut viewport = Viewport::new(64);
        let layout = viewport.layout(area(), 1.0, (32, 32));
        viewport.fit(&layout);
        // 300 / 32 = 9.4 이므로 단계 중 8이 가장 크다.
        assert_eq!(viewport.zoom(), 8);
        let fitted = viewport.layout(area(), 1.0, (32, 32));
        assert_eq!(fitted.origin, (200 - 128, 150 - 128));
    }

    #[test]
    fn set_zoom_keeps_anchor_pixel_in_place() {
        let mut viewport = Viewport::new(4);
        let before = viewport.layout(area(), 1.0, (32, 32));
        let anchor = before.area.center();
        let pixel_before = before.pixel_at(anchor);
        viewport.set_zoom(16, anchor, &before);
        let after = viewport.layout(area(), 1.0, (32, 32));
        assert_eq!(after.zoom, 16);
        assert_eq!(after.pixel_at(anchor), pixel_before);
    }
}
