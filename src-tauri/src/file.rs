//! 이미지 파일 읽기·쓰기와 공통 오류. 화면 쪽과는 행 우선 RGBA8(straight alpha) 바이트로 주고받는다.

use std::fmt;
use std::fs;
use std::io;
use std::path::{Path, PathBuf};

use image::codecs::png::PngEncoder;
use image::{ExtendedColorType, ImageEncoder, ImageReader, Limits};

/// 캔버스 한 변의 최대 픽셀 수. 화면 쪽 `MAX_IMAGE_SIDE`와 같아야 한다.
pub const MAX_IMAGE_SIDE: u32 = 4096;

/// 저장 중 실패해도 기존 파일이 깨지지 않게 먼저 쓰는 임시 파일의 확장자.
const TEMP_SUFFIX: &str = "tessera-tmp";

#[derive(Debug)]
pub enum FileError {
    Io(io::Error),
    Decode(image::ImageError),
    Encode(image::ImageError),
    InvalidSize {
        width: u32,
        height: u32,
    },
    BufferSizeMismatch {
        expected: usize,
        actual: usize,
    },
    /// 파일이나 요청 내용이 형식에 맞지 않는다.
    Malformed(String),
}

impl fmt::Display for FileError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Io(error) => write!(f, "{error}"),
            Self::Decode(error) => write!(f, "could not read the image: {error}"),
            Self::Encode(error) => write!(f, "could not encode PNG: {error}"),
            Self::InvalidSize { width, height } => write!(
                f,
                "image size {width}x{height} is out of range (1..={MAX_IMAGE_SIDE})"
            ),
            Self::BufferSizeMismatch { expected, actual } => {
                write!(f, "expected {expected} bytes of RGBA data, got {actual}")
            }
            Self::Malformed(reason) => write!(f, "invalid file: {reason}"),
        }
    }
}

impl std::error::Error for FileError {}

impl From<io::Error> for FileError {
    fn from(error: io::Error) -> Self {
        Self::Io(error)
    }
}

/// 디코딩한 이미지. `rgba`는 `width × height × 4` 바이트다.
#[derive(Debug, PartialEq, Eq)]
pub struct RgbaImage {
    pub width: u32,
    pub height: u32,
    pub rgba: Vec<u8>,
}

pub fn validate_size(width: u32, height: u32) -> Result<(), FileError> {
    let valid = |side: u32| (1..=MAX_IMAGE_SIDE).contains(&side);
    if valid(width) && valid(height) {
        Ok(())
    } else {
        Err(FileError::InvalidSize { width, height })
    }
}

/// 이미지 파일을 읽어 RGBA8로 바꾼다. 형식은 내용으로 판단한다.
pub fn load_image(path: &Path) -> Result<RgbaImage, FileError> {
    let mut reader = ImageReader::open(path)?.with_guessed_format()?;
    let mut limits = Limits::default();
    limits.max_image_width = Some(MAX_IMAGE_SIDE);
    limits.max_image_height = Some(MAX_IMAGE_SIDE);
    reader.limits(limits);
    let decoded = reader.decode().map_err(FileError::Decode)?.into_rgba8();
    let (width, height) = decoded.dimensions();
    validate_size(width, height)?;
    Ok(RgbaImage {
        width,
        height,
        rgba: decoded.into_raw(),
    })
}

/// RGBA8 바이트를 PNG로 저장한다.
pub fn save_png(path: &Path, width: u32, height: u32, rgba: &[u8]) -> Result<(), FileError> {
    validate_size(width, height)?;
    let expected = width as usize * height as usize * 4;
    if rgba.len() != expected {
        return Err(FileError::BufferSizeMismatch {
            expected,
            actual: rgba.len(),
        });
    }
    let mut encoded = Vec::new();
    PngEncoder::new(&mut encoded)
        .write_image(rgba, width, height, ExtendedColorType::Rgba8)
        .map_err(FileError::Encode)?;

    write_atomically(path, &encoded)
}

/// 임시 파일에 다 쓴 뒤 이름을 바꿔, 쓰다 실패해도 기존 파일이 깨지지 않게 한다.
pub fn write_atomically(path: &Path, bytes: &[u8]) -> Result<(), FileError> {
    let temp = temp_path(path);
    let result = fs::write(&temp, bytes).and_then(|()| fs::rename(&temp, path));
    if result.is_err() {
        let _ = fs::remove_file(&temp);
    }
    Ok(result?)
}

fn temp_path(path: &Path) -> PathBuf {
    let mut name = path.as_os_str().to_owned();
    name.push(".");
    name.push(TEMP_SUFFIX);
    PathBuf::from(name)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn scratch_dir(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("tessera-test-{name}-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn png_round_trip_keeps_translucent_pixels() {
        let dir = scratch_dir("round-trip");
        let path = dir.join("image.png");
        let rgba: Vec<u8> = (0..2 * 3 * 4).map(|v| (v * 10) as u8).collect();
        save_png(&path, 2, 3, &rgba).unwrap();
        let loaded = load_image(&path).unwrap();
        assert_eq!(
            loaded,
            RgbaImage {
                width: 2,
                height: 3,
                rgba
            }
        );
        assert!(!temp_path(&path).exists());
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn missing_file_is_io_error() {
        let error = load_image(Path::new("does-not-exist.png")).unwrap_err();
        assert!(matches!(error, FileError::Io(_)));
    }

    #[test]
    fn save_rejects_wrong_buffer_size() {
        let error = save_png(Path::new("unused.png"), 2, 2, &[0; 15]).unwrap_err();
        assert!(matches!(error, FileError::BufferSizeMismatch { .. }));
        assert!(matches!(
            validate_size(MAX_IMAGE_SIDE + 1, 1),
            Err(FileError::InvalidSize { .. })
        ));
    }
}
