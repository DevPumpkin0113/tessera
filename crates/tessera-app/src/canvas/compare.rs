//! 렌더링 방식 비교용 렌더러. 1단계 검증과 성능 측정에만 쓴다.

use std::sync::Arc;

use gpui::{Corners, RenderImage, Window, fill, rgb, rgba};
use image::{Frame, ImageBuffer};
use smallvec::SmallVec;
use tessera_core::{Image, PixelRect};

use super::layout::CanvasLayout;

const QUAD_BACKGROUND: u32 = 0xB0B0B0;

/// 픽셀마다 quad를 그린다. 같은 색이 가로로 이어지면 quad 하나로 합친다.
/// 그린 quad 수를 돌려준다.
pub fn paint_quads(image: &Image, layout: &CanvasLayout, window: &mut Window) -> u32 {
    let Some(visible) = layout.visible_pixels() else {
        return 0;
    };
    window.paint_quad(fill(layout.rect_bounds(visible), rgb(QUAD_BACKGROUND)));
    let mut count = 1;
    for y in visible.y..visible.bottom() {
        let row = &image.row(y)[visible.x as usize..visible.right() as usize];
        let mut start = 0;
        while start < row.len() {
            let color = row[start];
            let run = row[start..]
                .iter()
                .take_while(|&&next| next == color)
                .count();
            if color.a > 0 {
                let rect = PixelRect::new(visible.x + start as u32, y, run as u32, 1);
                let hex = (color.to_rgb_hex() << 8) | color.a as u32;
                window.paint_quad(fill(layout.rect_bounds(rect), rgba(hex)));
                count += 1;
            }
            start += run;
        }
    }
    count
}

/// 캔버스 크기 그대로인 이미지를 늘려 그린다. GPUI의 linear 샘플링 때문에 흐려지는지 보는 용도다.
#[derive(Default)]
pub struct RawImageRenderer {
    image: Option<Arc<RenderImage>>,
}

impl RawImageRenderer {
    pub fn invalidate(&mut self, window: &mut Window) {
        if let Some(image) = self.image.take() {
            window.drop_image(image).ok();
        }
    }

    pub fn paint(&mut self, image: &Image, layout: &CanvasLayout, window: &mut Window) -> u32 {
        let mut built = 0;
        let render_image = self.image.get_or_insert_with(|| {
            built = 1;
            build_unscaled(image)
        });
        let full = PixelRect::new(0, 0, image.width(), image.height());
        window
            .paint_image(
                layout.area,
                layout.rect_bounds(full),
                Corners::default(),
                render_image.clone(),
                0,
                false,
            )
            .ok();
        built
    }
}

fn build_unscaled(image: &Image) -> Arc<RenderImage> {
    let mut bytes = Vec::with_capacity(image.width() as usize * image.height() as usize * 4);
    for y in 0..image.height() {
        for color in image.row(y) {
            let shown = color.over_opaque(tessera_core::Rgba::from_rgb_hex(QUAD_BACKGROUND));
            bytes.extend_from_slice(&[shown.b, shown.g, shown.r, 255]);
        }
    }
    let buffer = ImageBuffer::from_raw(image.width(), image.height(), bytes)
        .expect("buffer size matches image");
    Arc::new(RenderImage::new(SmallVec::from_elem(Frame::new(buffer), 1)))
}
