//! PNG 파일 읽기·쓰기.
//!
//! 크레이트 안의 `image` 모듈과 이름이 겹치므로 외부 크레이트는 `::image`로 쓴다.

use std::fs;
use std::io;
use std::path::{Path, PathBuf};

use ::image::codecs::png::PngEncoder;
use ::image::{ExtendedColorType, ImageEncoder, ImageFormat, ImageReader, Limits};

use crate::Image;
use crate::image::{ImageError, MAX_IMAGE_SIDE};

#[derive(Debug)]
pub enum FileError {
    Io(io::Error),
    /// 이미지로 읽을 수 없거나 [`MAX_IMAGE_SIDE`]보다 크다.
    Decode(::image::ImageError),
    Encode(::image::ImageError),
    Image(ImageError),
}

impl std::fmt::Display for FileError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::Io(error) => write!(f, "{error}"),
            Self::Decode(error) => write!(f, "cannot read image: {error}"),
            Self::Encode(error) => write!(f, "cannot encode PNG: {error}"),
            Self::Image(error) => write!(f, "{error}"),
        }
    }
}

impl std::error::Error for FileError {}

impl From<io::Error> for FileError {
    fn from(error: io::Error) -> Self {
        Self::Io(error)
    }
}

/// 이미지 파일을 읽는다. 형식은 내용으로 판단하고, 크기 제한을 디코딩 전에 건다.
pub fn load_image(path: &Path) -> Result<Image, FileError> {
    let mut reader = ImageReader::open(path)?.with_guessed_format()?;
    let mut limits = Limits::default();
    limits.max_image_width = Some(MAX_IMAGE_SIDE);
    limits.max_image_height = Some(MAX_IMAGE_SIDE);
    reader.limits(limits);
    let decoded = reader.decode().map_err(FileError::Decode)?.into_rgba8();
    Image::from_rgba8(decoded.width(), decoded.height(), decoded.as_raw()).map_err(FileError::Image)
}

/// PNG로 저장한다. 중간에 실패해도 기존 파일이 망가지지 않게 임시 파일에 쓴 뒤 바꿔 넣는다.
pub fn save_png(image: &Image, path: &Path) -> Result<(), FileError> {
    let mut bytes = Vec::new();
    PngEncoder::new(&mut bytes)
        .write_image(
            &image.to_rgba8(),
            image.width(),
            image.height(),
            ExtendedColorType::Rgba8,
        )
        .map_err(FileError::Encode)?;
    let temp = temp_path(path);
    fs::write(&temp, &bytes)?;
    fs::rename(&temp, path).inspect_err(|_| {
        let _ = fs::remove_file(&temp);
    })?;
    Ok(())
}

/// 저장 대화상자가 확장자 없이 이름을 돌려줄 때 `.png`를 붙인다.
pub fn with_png_extension(path: PathBuf) -> PathBuf {
    if ImageFormat::from_path(&path).is_ok_and(|format| format == ImageFormat::Png) {
        path
    } else {
        let mut name = path.into_os_string();
        name.push(".png");
        PathBuf::from(name)
    }
}

fn temp_path(path: &Path) -> PathBuf {
    let mut name = path.as_os_str().to_owned();
    name.push(".tessera-tmp");
    PathBuf::from(name)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{PixelPos, Rgba};

    fn temp_dir() -> PathBuf {
        let dir = std::env::temp_dir().join(format!("tessera-test-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn png_round_trip_keeps_pixels() {
        let mut image = Image::new(3, 2);
        image.set(PixelPos::new(0, 0), Rgba::new(10, 20, 30, 255));
        image.set(PixelPos::new(2, 1), Rgba::new(200, 100, 50, 128));
        let path = temp_dir().join("round_trip.png");

        save_png(&image, &path).unwrap();
        let loaded = load_image(&path).unwrap();
        fs::remove_file(&path).unwrap();

        assert_eq!(loaded.width(), 3);
        assert_eq!(loaded.height(), 2);
        assert_eq!(loaded.to_rgba8(), image.to_rgba8());
    }

    #[test]
    fn missing_file_is_io_error() {
        let result = load_image(&temp_dir().join("does_not_exist.png"));
        assert!(matches!(result, Err(FileError::Io(_))));
    }

    #[test]
    fn png_extension_is_added_once() {
        assert_eq!(
            with_png_extension(PathBuf::from("a/sprite")),
            PathBuf::from("a/sprite.png")
        );
        assert_eq!(
            with_png_extension(PathBuf::from("a/sprite.PNG")),
            PathBuf::from("a/sprite.PNG")
        );
    }
}
