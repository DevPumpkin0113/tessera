//! 명령줄 도우미 `tessera-io`. 화면 없이 도는 CLI(`src/cli/`)가 파일 읽기·쓰기에 쓴다.
//! 앱과 같은 코드(`aseprite.rs`, `file.rs`)를 쓰고, 화면 쪽과 같은 스프라이트 묶음(`sprite.rs`)을 주고받는다.
//!
//! - `read <경로>`: .aseprite면 그대로, 다른 이미지면 레이어·프레임 하나짜리로 읽어 묶음을 표준 출력에 쓴다.
//! - `write-sprite`: 표준 입력의 저장 요청 묶음(경로 포함)을 .aseprite로 저장한다.
//! - `write-png <경로> <너비> <높이>`: 표준 입력의 RGBA 바이트를 PNG로 저장한다.

use std::io::{Read, Write};
use std::path::{Path, PathBuf};

use crate::aseprite;
use crate::file::{self, FileError};
use crate::sprite::{self, Sprite, SpriteCel, SpriteLayer};

const USAGE: &str = "usage: tessera-io read <path> | write-sprite < package | write-png <path> <width> <height> < rgba";
const IMAGE_LAYER_NAME: &str = "Layer 1";
const IMAGE_FRAME_DURATION: u16 = 100;

/// 실행하고 종료 코드를 돌려준다. 실패하면 이유를 표준 오류에 쓴다.
pub fn run(args: &[String]) -> i32 {
    match dispatch(args) {
        Ok(()) => 0,
        Err(message) => {
            eprintln!("{message}");
            1
        }
    }
}

fn dispatch(args: &[String]) -> Result<(), String> {
    let text = |error: FileError| error.to_string();
    match args {
        [command, path] if command == "read" => {
            let (sprite, warnings) = read(Path::new(path)).map_err(text)?;
            write_stdout(&sprite::encode_package(&sprite, &warnings))
        }
        [command] if command == "write-sprite" => {
            let (path, sprite) = sprite::decode_save_package(&read_stdin()?).map_err(text)?;
            file::write_atomically(
                &PathBuf::from(path),
                &aseprite::write(&sprite).map_err(text)?,
            )
            .map_err(text)
        }
        [command, path, width, height] if command == "write-png" => {
            let parse = |value: &str| {
                value
                    .parse::<u32>()
                    .map_err(|_| format!("bad size: {value}"))
            };
            file::save_png(
                Path::new(path),
                parse(width)?,
                parse(height)?,
                &read_stdin()?,
            )
            .map_err(text)
        }
        _ => Err(USAGE.into()),
    }
}

fn read(path: &Path) -> Result<(Sprite, Vec<String>), FileError> {
    let extension = path
        .extension()
        .and_then(|ext| ext.to_str())
        .map(str::to_ascii_lowercase);
    if matches!(extension.as_deref(), Some("aseprite" | "ase")) {
        let result = aseprite::read(&std::fs::read(path)?)?;
        return Ok((result.sprite, result.warnings));
    }
    let image = file::load_image(path)?;
    let sprite = Sprite {
        width: image.width,
        height: image.height,
        layers: vec![SpriteLayer {
            name: IMAGE_LAYER_NAME.into(),
            visible: true,
            opacity: u8::MAX,
            locked: false,
        }],
        durations: vec![IMAGE_FRAME_DURATION],
        cels: vec![SpriteCel {
            layer: 0,
            frame: 0,
            rgba: image.rgba,
        }],
        palette: Vec::new(),
    };
    Ok((sprite, Vec::new()))
}

fn read_stdin() -> Result<Vec<u8>, String> {
    let mut bytes = Vec::new();
    std::io::stdin()
        .read_to_end(&mut bytes)
        .map_err(|error| error.to_string())?;
    Ok(bytes)
}

fn write_stdout(bytes: &[u8]) -> Result<(), String> {
    let mut out = std::io::stdout().lock();
    out.write_all(bytes)
        .and_then(|()| out.flush())
        .map_err(|error| error.to_string())
}
