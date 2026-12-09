use crate::{PixelPos, Rgba};

/// 캔버스 한 변의 최대 픽셀 수. 픽셀아트 용도로 충분하고, 키운 타일 렌더링의 메모리를 묶어 둔다.
pub const MAX_IMAGE_SIDE: u32 = 4096;

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ImageError {
    /// 너비나 높이가 0이거나 [`MAX_IMAGE_SIDE`]를 넘는다.
    InvalidSize { width: u32, height: u32 },
    /// 바이트 수가 `너비 × 높이 × 4`와 다르다.
    BufferSizeMismatch { expected: usize, actual: usize },
}

impl std::fmt::Display for ImageError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::InvalidSize { width, height } => write!(
                f,
                "image size {width}x{height} is out of range (1..={MAX_IMAGE_SIDE})"
            ),
            Self::BufferSizeMismatch { expected, actual } => {
                write!(f, "expected {expected} bytes of RGBA data, got {actual}")
            }
        }
    }
}

impl std::error::Error for ImageError {}

/// 너비·높이가 [`Image`]로 만들 수 있는 범위인지 확인한다.
pub fn validate_size(width: u32, height: u32) -> Result<(), ImageError> {
    let valid = |side: u32| (1..=MAX_IMAGE_SIDE).contains(&side);
    if valid(width) && valid(height) {
        Ok(())
    } else {
        Err(ImageError::InvalidSize { width, height })
    }
}

/// RGBA 픽셀 버퍼. 행 우선(row-major)으로 저장한다.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Image {
    width: u32,
    height: u32,
    pixels: Vec<Rgba>,
}

impl Image {
    /// 투명한 이미지를 만든다. 크기가 범위를 벗어나면 패닉한다.
    /// 사용자 입력에서 온 크기는 먼저 [`validate_size`]로 확인한다.
    pub fn new(width: u32, height: u32) -> Self {
        validate_size(width, height).expect("image size must be validated by the caller");
        Self {
            width,
            height,
            pixels: vec![Rgba::TRANSPARENT; width as usize * height as usize],
        }
    }

    /// 행 우선 RGBA8 바이트(straight alpha)로 이미지를 만든다.
    pub fn from_rgba8(width: u32, height: u32, bytes: &[u8]) -> Result<Self, ImageError> {
        validate_size(width, height)?;
        let expected = width as usize * height as usize * 4;
        if bytes.len() != expected {
            return Err(ImageError::BufferSizeMismatch {
                expected,
                actual: bytes.len(),
            });
        }
        let pixels = bytes
            .as_chunks::<4>()
            .0
            .iter()
            .map(|&[r, g, b, a]| Rgba::new(r, g, b, a))
            .collect();
        Ok(Self {
            width,
            height,
            pixels,
        })
    }

    /// 행 우선 RGBA8 바이트(straight alpha).
    pub fn to_rgba8(&self) -> Vec<u8> {
        self.pixels
            .iter()
            .flat_map(|p| [p.r, p.g, p.b, p.a])
            .collect()
    }

    pub fn width(&self) -> u32 {
        self.width
    }

    pub fn height(&self) -> u32 {
        self.height
    }

    pub fn contains(&self, pos: PixelPos) -> bool {
        pos.x >= 0 && pos.y >= 0 && (pos.x as u32) < self.width && (pos.y as u32) < self.height
    }

    pub fn get(&self, pos: PixelPos) -> Option<Rgba> {
        self.index(pos).map(|index| self.pixels[index])
    }

    /// 픽셀을 바꾼다. 캔버스 밖이거나 값이 같으면 `false`를 돌려준다.
    pub fn set(&mut self, pos: PixelPos, color: Rgba) -> bool {
        match self.index(pos) {
            Some(index) if self.pixels[index] != color => {
                self.pixels[index] = color;
                true
            }
            _ => false,
        }
    }

    /// 한 행의 픽셀. 렌더러가 줄 단위로 복사할 때 쓴다.
    pub fn row(&self, y: u32) -> &[Rgba] {
        let start = y as usize * self.width as usize;
        &self.pixels[start..start + self.width as usize]
    }

    /// 픽셀 위치를 버퍼 인덱스로 바꾼다. 캔버스 밖이면 `None`.
    pub(crate) fn index(&self, pos: PixelPos) -> Option<usize> {
        self.contains(pos)
            .then(|| pos.y as usize * self.width as usize + pos.x as usize)
    }

    pub(crate) fn position_of(&self, index: usize) -> PixelPos {
        let width = self.width as usize;
        PixelPos::new((index % width) as i32, (index / width) as i32)
    }

    pub(crate) fn at(&self, index: usize) -> Rgba {
        self.pixels[index]
    }

    pub(crate) fn set_at(&mut self, index: usize, color: Rgba) {
        self.pixels[index] = color;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn set_and_get_inside_bounds() {
        let mut image = Image::new(4, 3);
        let pos = PixelPos::new(3, 2);
        assert!(image.set(pos, Rgba::BLACK));
        assert_eq!(image.get(pos), Some(Rgba::BLACK));
        assert_eq!(image.row(2)[3], Rgba::BLACK);
    }

    #[test]
    fn rgba8_round_trip() {
        let bytes: Vec<u8> = (0..2 * 3 * 4).map(|v| v as u8).collect();
        let image = Image::from_rgba8(2, 3, &bytes).unwrap();
        assert_eq!(image.get(PixelPos::new(1, 0)), Some(Rgba::new(4, 5, 6, 7)));
        assert_eq!(image.to_rgba8(), bytes);
    }

    #[test]
    fn rejects_bad_sizes() {
        assert!(Image::from_rgba8(2, 2, &[0; 15]).is_err());
        assert!(Image::from_rgba8(0, 2, &[]).is_err());
        assert!(validate_size(MAX_IMAGE_SIDE + 1, 1).is_err());
        assert!(validate_size(MAX_IMAGE_SIDE, 1).is_ok());
    }

    #[test]
    fn set_reports_no_change() {
        let mut image = Image::new(2, 2);
        assert!(!image.set(PixelPos::new(0, 0), Rgba::TRANSPARENT));
        assert!(!image.set(PixelPos::new(-1, 0), Rgba::BLACK));
        assert!(!image.set(PixelPos::new(2, 0), Rgba::BLACK));
    }
}
