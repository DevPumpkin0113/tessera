//! tessera의 문서 모델과 편집 로직. UI 프레임워크에 의존하지 않는다.
//!
//! 지금은 이미지 한 장만 다룬다. 이후 Aseprite처럼 Sprite → Layer/Frame → Cel → Image
//! 구조로 넓힐 때 [`Image`]가 Cel이 가리키는 픽셀 버퍼 자리가 된다.

mod color;
mod document;
mod file;
mod geometry;
mod history;
mod image;
mod tool;

pub use color::Rgba;
pub use document::Document;
pub use file::{FileError, load_image, save_png, with_png_extension};
pub use geometry::{PixelPos, PixelRect};
pub use image::{Image, ImageError, MAX_IMAGE_SIDE, validate_size};
pub use tool::{Stroke, Tool};
