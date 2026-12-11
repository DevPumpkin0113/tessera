//! 시스템 클립보드의 그림. 다른 프로그램에서 복사한 그림을 붙여 넣고, tessera에서 복사한 그림을 내보낸다.
//! 글자 복사(경로 복사)는 화면 쪽이 클립보드 플러그인으로 한다.

use std::borrow::Cow;

use arboard::{Clipboard, Error, ImageData};

use crate::file::{self, RgbaImage};

/// 클립보드의 그림. 그림이 없으면(비었거나 글자뿐) `None`.
pub fn read_image() -> Result<Option<RgbaImage>, String> {
    let mut clipboard = Clipboard::new().map_err(|error| error.to_string())?;
    let image = match clipboard.get_image() {
        Ok(image) => image,
        Err(Error::ContentNotAvailable) => return Ok(None),
        Err(error) => return Err(error.to_string()),
    };
    let (width, height) = (image.width as u32, image.height as u32);
    file::validate_size(width, height).map_err(|error| error.to_string())?;
    Ok(Some(RgbaImage {
        width,
        height,
        rgba: image.bytes.into_owned(),
    }))
}

pub fn write_image(width: u32, height: u32, rgba: &[u8]) -> Result<(), String> {
    file::validate_size(width, height).map_err(|error| error.to_string())?;
    if rgba.len() != width as usize * height as usize * 4 {
        return Err("RGBA length does not match the image size".into());
    }
    let mut clipboard = Clipboard::new().map_err(|error| error.to_string())?;
    clipboard
        .set_image(ImageData {
            width: width as usize,
            height: height as usize,
            bytes: Cow::Borrowed(rgba),
        })
        .map_err(|error| error.to_string())
}
