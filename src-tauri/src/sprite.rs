//! 레이어·프레임이 있는 그림(스프라이트)과, 화면 쪽과 주고받는 바이트 묶음.
//!
//! 묶음: `[머리말 길이 u32][머리말 JSON][셀 RGBA 바이트...]`. 머리말에는 크기, 레이어, 프레임,
//! 셀 목록, 팔레트를 적고, 픽셀은 JSON을 거치지 않게 셀 순서대로 뒤에 붙인다.
//! 셀은 모두 캔버스 크기다. 파일 형식의 셀 위치·크기는 파일 모듈이 맞춘다.

use serde::{Deserialize, Serialize};

use crate::file::{FileError, validate_size};

const HEADER_LEN_BYTES: usize = 4;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SpriteLayer {
    pub name: String,
    pub visible: bool,
    /// 레이어 불투명도(0~255). 셀 픽셀의 알파에 곱해 합친다.
    #[serde(default = "opaque")]
    pub opacity: u8,
    /// 잠긴 레이어(.aseprite에서 Editable 표시가 없는 레이어).
    #[serde(default)]
    pub locked: bool,
}

fn opaque() -> u8 {
    u8::MAX
}

/// 한 레이어·프레임의 그림. `rgba`는 캔버스 크기다.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SpriteCel {
    pub layer: usize,
    pub frame: usize,
    pub rgba: Vec<u8>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Sprite {
    pub width: u32,
    pub height: u32,
    /// 아래에서 위 순서.
    pub layers: Vec<SpriteLayer>,
    /// 프레임마다 길이(밀리초).
    pub durations: Vec<u16>,
    pub cels: Vec<SpriteCel>,
    pub palette: Vec<[u8; 4]>,
}

impl Sprite {
    pub fn cel_len(&self) -> usize {
        self.width as usize * self.height as usize * 4
    }

    pub fn validate(&self) -> Result<(), FileError> {
        validate_size(self.width, self.height)?;
        let malformed = |reason: &str| FileError::Malformed(reason.to_string());
        if self.layers.is_empty() || self.durations.is_empty() {
            return Err(malformed("a sprite needs at least one layer and one frame"));
        }
        if self.durations.len() > usize::from(u16::MAX) || self.layers.len() > usize::from(u16::MAX)
        {
            return Err(malformed("too many layers or frames"));
        }
        for cel in &self.cels {
            if cel.layer >= self.layers.len() || cel.frame >= self.durations.len() {
                return Err(malformed("cel refers to a missing layer or frame"));
            }
            if cel.rgba.len() != self.cel_len() {
                return Err(FileError::BufferSizeMismatch {
                    expected: self.cel_len(),
                    actual: cel.rgba.len(),
                });
            }
        }
        Ok(())
    }
}

/// 묶음 머리말. 저장 요청이면 `path`, 읽기 응답이면 `warnings`를 함께 쓴다.
#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct PackageHeader {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    path: Option<String>,
    width: u32,
    height: u32,
    layers: Vec<SpriteLayer>,
    durations: Vec<u16>,
    /// 셀마다 `[레이어, 프레임]`. 픽셀은 이 순서로 뒤에 붙는다.
    cels: Vec<[usize; 2]>,
    palette: Vec<[u8; 4]>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    warnings: Vec<String>,
}

/// 읽은 스프라이트를 화면 쪽에 보낼 묶음으로 만든다.
pub fn encode_package(sprite: &Sprite, warnings: &[String]) -> Vec<u8> {
    let header = PackageHeader {
        path: None,
        width: sprite.width,
        height: sprite.height,
        layers: sprite.layers.clone(),
        durations: sprite.durations.clone(),
        cels: sprite
            .cels
            .iter()
            .map(|cel| [cel.layer, cel.frame])
            .collect(),
        palette: sprite.palette.clone(),
        warnings: warnings.to_vec(),
    };
    let json = serde_json::to_vec(&header).expect("package header serializes");
    let pixels: usize = sprite.cels.iter().map(|cel| cel.rgba.len()).sum();
    let mut bytes = Vec::with_capacity(HEADER_LEN_BYTES + json.len() + pixels);
    bytes.extend_from_slice(&(json.len() as u32).to_le_bytes());
    bytes.extend_from_slice(&json);
    for cel in &sprite.cels {
        bytes.extend_from_slice(&cel.rgba);
    }
    bytes
}

/// 화면 쪽 저장 요청 묶음을 저장 경로와 스프라이트로 푼다.
pub fn decode_save_package(body: &[u8]) -> Result<(String, Sprite), FileError> {
    let malformed = |reason: String| FileError::Malformed(reason);
    let len_bytes = body
        .get(..HEADER_LEN_BYTES)
        .ok_or_else(|| malformed("missing header length".into()))?;
    let json_len = u32::from_le_bytes(len_bytes.try_into().expect("4 bytes")) as usize;
    let json = body
        .get(HEADER_LEN_BYTES..HEADER_LEN_BYTES + json_len)
        .ok_or_else(|| malformed("truncated header".into()))?;
    let header: PackageHeader =
        serde_json::from_slice(json).map_err(|error| malformed(error.to_string()))?;
    let path = header
        .path
        .ok_or_else(|| malformed("missing path".into()))?;
    let mut sprite = Sprite {
        width: header.width,
        height: header.height,
        layers: header.layers,
        durations: header.durations,
        cels: Vec::new(),
        palette: header.palette,
    };
    validate_size(sprite.width, sprite.height)?;
    let mut pixels = &body[HEADER_LEN_BYTES + json_len..];
    let cel_len = sprite.cel_len();
    let expected = cel_len * header.cels.len();
    if pixels.len() != expected {
        return Err(FileError::BufferSizeMismatch {
            expected,
            actual: pixels.len(),
        });
    }
    for [layer, frame] in header.cels {
        let (rgba, rest) = pixels.split_at(cel_len);
        sprite.cels.push(SpriteCel {
            layer,
            frame,
            rgba: rgba.to_vec(),
        });
        pixels = rest;
    }
    sprite.validate()?;
    Ok((path, sprite))
}

#[cfg(test)]
mod tests {
    use super::*;

    pub fn sample() -> Sprite {
        Sprite {
            width: 2,
            height: 1,
            layers: vec![SpriteLayer {
                name: "바탕".into(),
                visible: true,
                opacity: 200,
                locked: true,
            }],
            durations: vec![100, 250],
            cels: vec![SpriteCel {
                layer: 0,
                frame: 1,
                rgba: vec![1, 2, 3, 4, 5, 6, 7, 8],
            }],
            palette: vec![[0, 0, 0, 255]],
        }
    }

    /// 읽기 응답 묶음에 경로를 넣어 저장 요청 묶음처럼 만든다.
    fn as_save_request(sprite: &Sprite, path: &str) -> Vec<u8> {
        let package = encode_package(sprite, &[]);
        let json_len = u32::from_le_bytes(package[..4].try_into().unwrap()) as usize;
        let mut header: serde_json::Value =
            serde_json::from_slice(&package[4..4 + json_len]).unwrap();
        header["path"] = path.into();
        let json = serde_json::to_vec(&header).unwrap();
        let mut body = (json.len() as u32).to_le_bytes().to_vec();
        body.extend_from_slice(&json);
        body.extend_from_slice(&package[4 + json_len..]);
        body
    }

    #[test]
    fn package_round_trip() {
        let sprite = sample();
        let (path, decoded) =
            decode_save_package(&as_save_request(&sprite, "C:/a.aseprite")).unwrap();
        assert_eq!(path, "C:/a.aseprite");
        assert_eq!(decoded, sprite);
    }

    #[test]
    fn package_with_wrong_pixel_count_is_rejected() {
        let mut body = as_save_request(&sample(), "a");
        body.pop();
        assert!(matches!(
            decode_save_package(&body),
            Err(FileError::BufferSizeMismatch { .. })
        ));
        assert!(decode_save_package(&[1, 0]).is_err());
    }
}
