//! 기본 렌더러: 캔버스를 타일로 나누고, 각 타일을 **화면 장치 픽셀 크기로 미리 키운** 이미지로 올린다.
//!
//! GPUI의 Windows(D3D11) 렌더러는 이미지 샘플러가 `MIN_MAG_MIP_LINEAR`로 고정이라
//! 작은 이미지를 늘려 그리면 흐려진다. 이미지를 화면에 1:1로 그리면 샘플 위치가 텍셀 중심에
//! 정확히 떨어져 linear 필터여도 보간이 일어나지 않는다.

use std::collections::{HashMap, HashSet};
use std::sync::Arc;

use gpui::{Corners, RenderImage, Window};
use image::{Frame, ImageBuffer};
use smallvec::SmallVec;
use tessera_core::{Image, PixelRect, Rgba};

use super::layout::CanvasLayout;

/// 타일 이미지 한 변의 최대 장치 픽셀 수. GPUI는 512를 넘는 이미지를 아틀라스 대신
/// 전용 텍스처로 올리므로 그 아래로 맞춘다.
const MAX_TILE_DEVICE_PX: u32 = 512;
/// 투명 배경 체크무늬 한 칸의 캔버스 픽셀 크기. 칸이 픽셀 하나보다 크면 픽셀 격자와 구분된다.
const CHECKER_CANVAS_PX: u32 = 4;
const CHECKER_LIGHT: Rgba = Rgba::from_rgb_hex(0xC8C8C8);
const CHECKER_DARK: Rgba = Rgba::from_rgb_hex(0x989898);

type TileKey = (u32, u32);

#[derive(Default)]
pub struct TileRenderer {
    zoom: u32,
    tile_px: u32,
    tiles: HashMap<TileKey, Arc<RenderImage>>,
}

impl TileRenderer {
    /// 바뀐 영역에 걸친 타일을 버린다. 다음 그리기에서 다시 만든다.
    pub fn invalidate(&mut self, rect: PixelRect, window: &mut Window) {
        if self.tile_px == 0 {
            return;
        }
        let tile_px = self.tile_px;
        let stale: Vec<TileKey> = self
            .tiles
            .keys()
            .copied()
            .filter(|&(tx, ty)| tile_rect_unclipped(tx, ty, tile_px).intersects(&rect))
            .collect();
        for key in stale {
            if let Some(image) = self.tiles.remove(&key) {
                window.drop_image(image).ok();
            }
        }
    }

    pub fn clear(&mut self, window: &mut Window) {
        for (_, image) in self.tiles.drain() {
            window.drop_image(image).ok();
        }
    }

    /// 보이는 타일을 그린다. 새로 만든 타일 수를 돌려준다.
    pub fn paint(&mut self, image: &Image, layout: &CanvasLayout, window: &mut Window) -> u32 {
        if layout.zoom != self.zoom {
            self.clear(window);
            self.zoom = layout.zoom;
            self.tile_px = (MAX_TILE_DEVICE_PX / layout.zoom).max(1);
        }
        let Some(visible) = layout.visible_pixels() else {
            self.clear(window);
            return 0;
        };

        let tile_px = self.tile_px;
        let mut built = 0;
        let mut painted = HashSet::new();
        for ty in visible.y / tile_px..=(visible.bottom() - 1) / tile_px {
            for tx in visible.x / tile_px..=(visible.right() - 1) / tile_px {
                let rect = clip_to_image(tile_rect_unclipped(tx, ty, tile_px), image);
                let tile = self.tiles.entry((tx, ty)).or_insert_with(|| {
                    built += 1;
                    build_tile(image, rect, layout.zoom)
                });
                window
                    .paint_image(
                        layout.area,
                        layout.rect_bounds(rect),
                        Corners::default(),
                        tile.clone(),
                        0,
                        false,
                    )
                    .ok();
                painted.insert((tx, ty));
            }
        }

        // 화면 밖 타일은 버린다. 크게 확대하면 전체 타일이 수백 MB가 될 수 있다.
        let offscreen: Vec<TileKey> = self
            .tiles
            .keys()
            .copied()
            .filter(|key| !painted.contains(key))
            .collect();
        for key in offscreen {
            if let Some(image) = self.tiles.remove(&key) {
                window.drop_image(image).ok();
            }
        }
        built
    }
}

fn tile_rect_unclipped(tx: u32, ty: u32, tile_px: u32) -> PixelRect {
    PixelRect::new(tx * tile_px, ty * tile_px, tile_px, tile_px)
}

fn clip_to_image(rect: PixelRect, image: &Image) -> PixelRect {
    let right = rect.right().min(image.width());
    let bottom = rect.bottom().min(image.height());
    PixelRect::new(rect.x, rect.y, right - rect.x, bottom - rect.y)
}

/// 캔버스 픽셀 하나를 `zoom`×`zoom` 장치 픽셀로 키운 BGRA 타일을 만든다.
/// 투명한 부분은 체크무늬 위에 합성한다.
fn build_tile(image: &Image, rect: PixelRect, zoom: u32) -> Arc<RenderImage> {
    let width = rect.width * zoom;
    let height = rect.height * zoom;
    let row_bytes = width as usize * 4;
    let mut bytes = vec![0u8; row_bytes * height as usize];

    for (row_index, y) in (rect.y..rect.bottom()).enumerate() {
        let source = &image.row(y)[rect.x as usize..rect.right() as usize];
        let first_row = row_index * zoom as usize * row_bytes;
        fill_device_row(
            &mut bytes[first_row..first_row + row_bytes],
            source,
            rect.x,
            y,
        );
        // 캔버스 픽셀 한 줄 안의 장치 픽셀 줄은 모두 같으므로 첫 줄을 복사한다.
        for sub_row in 1..zoom as usize {
            bytes.copy_within(
                first_row..first_row + row_bytes,
                first_row + sub_row * row_bytes,
            );
        }
    }

    let buffer =
        ImageBuffer::from_raw(width, height, bytes).expect("tile buffer size matches dimensions");
    Arc::new(RenderImage::new(SmallVec::from_elem(Frame::new(buffer), 1)))
}

fn fill_device_row(dest: &mut [u8], source: &[Rgba], first_x: u32, y: u32) {
    let zoom = dest.len() / 4 / source.len();
    for (column, &color) in source.iter().enumerate() {
        let x = first_x + column as u32;
        let shown = if color.a == 255 {
            color
        } else {
            let light = (x / CHECKER_CANVAS_PX + y / CHECKER_CANVAS_PX).is_multiple_of(2);
            color.over_opaque(if light { CHECKER_LIGHT } else { CHECKER_DARK })
        };
        let start = column * zoom * 4;
        for pixel in dest[start..start + zoom * 4].as_chunks_mut::<4>().0 {
            write_bgra(pixel, shown);
        }
    }
}

/// GPUI의 `RenderImage`는 BGRA 바이트 순서를 기대한다.
fn write_bgra(pixel: &mut [u8], color: Rgba) {
    pixel.copy_from_slice(&[color.b, color.g, color.r, color.a]);
}

#[cfg(test)]
mod tests {
    use super::*;
    use tessera_core::PixelPos;

    #[test]
    fn tile_is_scaled_by_zoom_with_hard_edges() {
        let mut image = Image::new(4, 4);
        image.set(PixelPos::new(1, 0), Rgba::from_rgb_hex(0x112233));
        let tile = build_tile(&image, PixelRect::new(0, 0, 2, 1), 3);
        let bytes = tile.as_bytes(0).unwrap();
        let size = tile.size(0);
        assert_eq!((size.width.0, size.height.0), (6, 3));
        // 두 번째 캔버스 픽셀(장치 x=3..6)은 모든 줄에서 정확히 같은 색이다.
        for y in 0..3 {
            for x in 3..6 {
                let index = (y * 6 + x) * 4;
                assert_eq!(&bytes[index..index + 4], &[0x33, 0x22, 0x11, 0xFF]);
            }
        }
    }

    #[test]
    fn transparent_pixels_show_checker() {
        let image = Image::new(8, 1);
        let tile = build_tile(&image, PixelRect::new(0, 0, 8, 1), 1);
        let bytes = tile.as_bytes(0).unwrap();
        let light = [CHECKER_LIGHT.b, CHECKER_LIGHT.g, CHECKER_LIGHT.r, 255];
        let dark = [CHECKER_DARK.b, CHECKER_DARK.g, CHECKER_DARK.r, 255];
        assert_eq!(&bytes[0..4], &light);
        assert_eq!(&bytes[4 * 4..5 * 4], &dark);
    }
}
