//! .aseprite 파일 읽기·쓰기. 공개 파일 명세(Aseprite 저장소 `docs/ase-file-specs.md`)만 보고 만들었다.
//!
//! tessera 문서는 RGBA 일반 레이어 × 프레임뿐이라, 읽을 때 tessera에 없는 정보는 아래처럼 바꾸고
//! 경고 목록으로 알린다. 그대로 다시 저장하면 그 정보는 파일에서 빠진다.
//! - 회색조·인덱스 색 모드 → RGBA
//! - 그룹 → 풀어서 일반 레이어만 남김(숨긴 그룹 안의 레이어는 숨김)
//! - 레이어·셀 불투명도 → 픽셀 알파에 곱함
//! - 혼합 모드, 셀 z-index, 링크된 셀, 태그, 슬라이스, 타일맵, 사용자 데이터 → 버림(링크된 셀은 복사)

use std::io::{Read, Write};

use flate2::Compression;
use flate2::read::ZlibDecoder;
use flate2::write::ZlibEncoder;

use crate::file::{FileError, MAX_IMAGE_SIDE, validate_size};
use crate::sprite::{Sprite, SpriteCel, SpriteLayer};

const FILE_MAGIC: u16 = 0xA5E0;
const FRAME_MAGIC: u16 = 0xF1FA;
const HEADER_LEN: usize = 128;
const FRAME_HEADER_LEN: usize = 16;
const CHUNK_HEADER_LEN: usize = 6;

const CHUNK_OLD_PALETTE: u16 = 0x0004;
const CHUNK_LAYER: u16 = 0x2004;
const CHUNK_CEL: u16 = 0x2005;
const CHUNK_COLOR_PROFILE: u16 = 0x2007;
const CHUNK_EXTERNAL_FILES: u16 = 0x2008;
const CHUNK_TAGS: u16 = 0x2018;
const CHUNK_PALETTE: u16 = 0x2019;
const CHUNK_USER_DATA: u16 = 0x2020;
const CHUNK_SLICE: u16 = 0x2022;
const CHUNK_TILESET: u16 = 0x2023;

const DEPTH_RGBA: u16 = 32;
const DEPTH_GRAYSCALE: u16 = 16;
const DEPTH_INDEXED: u16 = 8;

const HEADER_FLAG_LAYER_OPACITY: u32 = 1;

const LAYER_FLAG_VISIBLE: u16 = 1;
const LAYER_FLAG_EDITABLE: u16 = 2;
const LAYER_FLAG_BACKGROUND: u16 = 8;
const LAYER_TYPE_NORMAL: u16 = 0;
const LAYER_TYPE_GROUP: u16 = 1;
const LAYER_TYPE_TILEMAP: u16 = 2;
const BLEND_NORMAL: u16 = 0;

const CEL_RAW: u16 = 0;
const CEL_LINKED: u16 = 1;
const CEL_COMPRESSED: u16 = 2;

const COLOR_PROFILE_SRGB: u16 = 1;
const OPAQUE: u8 = 255;
/// 셀 한 변의 상한. 셀은 캔버스보다 클 수 있지만 메모리를 지키려고 제한한다.
const MAX_CEL_SIDE: u32 = MAX_IMAGE_SIDE * 2;
/// 프레임 길이 필드(deprecated)와 Aseprite 기본 격자 크기. 쓸 때만 쓴다.
const DEFAULT_SPEED: u16 = 100;
const DEFAULT_GRID_SIZE: u16 = 16;

/// 읽은 결과와, tessera로 옮기며 바뀌거나 빠진 내용의 설명.
pub struct ReadResult {
    pub sprite: Sprite,
    pub warnings: Vec<String>,
}

pub fn read(bytes: &[u8]) -> Result<ReadResult, FileError> {
    Parser::default().parse(bytes)
}

/// 스프라이트를 .aseprite 바이트로 만든다. 셀은 투명하지 않은 영역만 잘라 zlib으로 압축한다.
pub fn write(sprite: &Sprite) -> Result<Vec<u8>, FileError> {
    sprite.validate()?;
    let mut out = vec![0u8; HEADER_LEN];
    for (frame, &duration) in sprite.durations.iter().enumerate() {
        let mut chunks: Vec<Vec<u8>> = Vec::new();
        if frame == 0 {
            chunks.push(color_profile_chunk());
            chunks.push(palette_chunk(&sprite.palette));
            chunks.extend(sprite.layers.iter().map(layer_chunk));
        }
        for cel in sprite.cels.iter().filter(|cel| cel.frame == frame) {
            if let Some(chunk) = cel_chunk(sprite, cel)? {
                chunks.push(chunk);
            }
        }
        write_frame(&mut out, duration, &chunks);
    }
    let palette_len = palette_entries(&sprite.palette).len();
    let mut header = Writer::default();
    header.u32(out.len() as u32);
    header.u16(FILE_MAGIC);
    header.u16(sprite.durations.len() as u16);
    header.u16(sprite.width as u16);
    header.u16(sprite.height as u16);
    header.u16(DEPTH_RGBA);
    header.u32(HEADER_FLAG_LAYER_OPACITY);
    header.u16(DEFAULT_SPEED);
    header.u32(0);
    header.u32(0);
    header.u8(0); // 투명색 인덱스(인덱스 모드 전용)
    header.zeros(3);
    header.u16(palette_len as u16);
    header.u8(1); // 픽셀 비율 1:1
    header.u8(1);
    header.u16(0); // 격자 위치
    header.u16(0);
    header.u16(DEFAULT_GRID_SIZE);
    header.u16(DEFAULT_GRID_SIZE);
    header.zeros(HEADER_LEN - header.bytes.len());
    out[..HEADER_LEN].copy_from_slice(&header.bytes);
    Ok(out)
}

// ---- 쓰기 ----

#[derive(Default)]
struct Writer {
    bytes: Vec<u8>,
}

impl Writer {
    fn u8(&mut self, value: u8) {
        self.bytes.push(value);
    }
    fn u16(&mut self, value: u16) {
        self.bytes.extend_from_slice(&value.to_le_bytes());
    }
    fn i16(&mut self, value: i16) {
        self.bytes.extend_from_slice(&value.to_le_bytes());
    }
    fn u32(&mut self, value: u32) {
        self.bytes.extend_from_slice(&value.to_le_bytes());
    }
    fn zeros(&mut self, count: usize) {
        self.bytes.resize(self.bytes.len() + count, 0);
    }
    fn string(&mut self, text: &str) {
        let bytes = truncate_utf8(text, usize::from(u16::MAX));
        self.u16(bytes.len() as u16);
        self.bytes.extend_from_slice(bytes);
    }
    /// 청크 머리말(크기, 종류)을 붙여 청크 하나로 만든다.
    fn into_chunk(self, kind: u16) -> Vec<u8> {
        let mut chunk = Writer::default();
        chunk.u32((CHUNK_HEADER_LEN + self.bytes.len()) as u32);
        chunk.u16(kind);
        chunk.bytes.extend_from_slice(&self.bytes);
        chunk.bytes
    }
}

fn truncate_utf8(text: &str, max: usize) -> &[u8] {
    let mut end = text.len().min(max);
    while !text.is_char_boundary(end) {
        end -= 1;
    }
    &text.as_bytes()[..end]
}

fn write_frame(out: &mut Vec<u8>, duration: u16, chunks: &[Vec<u8>]) {
    let size: usize = FRAME_HEADER_LEN + chunks.iter().map(Vec::len).sum::<usize>();
    let mut header = Writer::default();
    header.u32(size as u32);
    header.u16(FRAME_MAGIC);
    header.u16(chunks.len().min(usize::from(u16::MAX)) as u16);
    header.u16(duration);
    header.zeros(2);
    header.u32(chunks.len() as u32);
    out.extend_from_slice(&header.bytes);
    for chunk in chunks {
        out.extend_from_slice(chunk);
    }
}

fn color_profile_chunk() -> Vec<u8> {
    let mut data = Writer::default();
    data.u16(COLOR_PROFILE_SRGB);
    data.u16(0); // 고정 감마 쓰지 않음
    data.u32(0);
    data.zeros(8);
    data.into_chunk(CHUNK_COLOR_PROFILE)
}

/// 빈 팔레트는 검정 한 칸으로 쓴다. 팔레트가 비어 있는 파일을 다른 프로그램이 받아 줄지 몰라서다.
fn palette_entries(palette: &[[u8; 4]]) -> &[[u8; 4]] {
    const FALLBACK: &[[u8; 4]] = &[[0, 0, 0, OPAQUE]];
    if palette.is_empty() {
        FALLBACK
    } else {
        palette
    }
}

fn palette_chunk(palette: &[[u8; 4]]) -> Vec<u8> {
    let entries = palette_entries(palette);
    let mut data = Writer::default();
    data.u32(entries.len() as u32);
    data.u32(0);
    data.u32(entries.len() as u32 - 1);
    data.zeros(8);
    for &[r, g, b, a] in entries {
        data.u16(0); // 이름 없음
        data.bytes.extend_from_slice(&[r, g, b, a]);
    }
    data.into_chunk(CHUNK_PALETTE)
}

fn layer_chunk(layer: &SpriteLayer) -> Vec<u8> {
    let mut data = Writer::default();
    let visible = if layer.visible { LAYER_FLAG_VISIBLE } else { 0 };
    let editable = if layer.locked { 0 } else { LAYER_FLAG_EDITABLE };
    data.u16(visible | editable);
    data.u16(LAYER_TYPE_NORMAL);
    data.u16(0); // 자식 단계
    data.u16(0); // 기본 너비·높이(무시되는 값)
    data.u16(0);
    data.u16(BLEND_NORMAL);
    data.u8(layer.opacity);
    data.zeros(3);
    data.string(&layer.name);
    data.into_chunk(CHUNK_LAYER)
}

/// 투명하지 않은 영역만 잘라 압축한다. 다 투명하면 셀을 쓰지 않는다.
fn cel_chunk(sprite: &Sprite, cel: &SpriteCel) -> Result<Option<Vec<u8>>, FileError> {
    let Some((x, y, width, height)) = opaque_bounds(sprite.width, sprite.height, &cel.rgba) else {
        return Ok(None);
    };
    let stride = sprite.width as usize * 4;
    let mut encoder = ZlibEncoder::new(Vec::new(), Compression::default());
    for row in y..y + height {
        let start = row as usize * stride + x as usize * 4;
        encoder.write_all(&cel.rgba[start..start + width as usize * 4])?;
    }
    let compressed = encoder.finish()?;

    let mut data = Writer::default();
    data.u16(cel.layer as u16);
    data.i16(x as i16);
    data.i16(y as i16);
    data.u8(OPAQUE);
    data.u16(CEL_COMPRESSED);
    data.i16(0); // z-index
    data.zeros(5);
    data.u16(width as u16);
    data.u16(height as u16);
    data.bytes.extend_from_slice(&compressed);
    Ok(Some(data.into_chunk(CHUNK_CEL)))
}

/// 알파가 0이 아닌 픽셀을 모두 담는 사각형 `(x, y, 너비, 높이)`.
fn opaque_bounds(width: u32, height: u32, rgba: &[u8]) -> Option<(u32, u32, u32, u32)> {
    let (mut left, mut top, mut right, mut bottom) = (width, height, 0, 0);
    for y in 0..height {
        for x in 0..width {
            if rgba[(y * width + x) as usize * 4 + 3] != 0 {
                left = left.min(x);
                right = right.max(x + 1);
                top = top.min(y);
                bottom = bottom.max(y + 1);
            }
        }
    }
    (left < right).then(|| (left, top, right - left, bottom - top))
}

// ---- 읽기 ----

struct Reader<'a> {
    bytes: &'a [u8],
    pos: usize,
}

impl<'a> Reader<'a> {
    fn new(bytes: &'a [u8]) -> Self {
        Self { bytes, pos: 0 }
    }
    fn take(&mut self, count: usize) -> Result<&'a [u8], FileError> {
        let end = self
            .pos
            .checked_add(count)
            .filter(|&end| end <= self.bytes.len());
        let end = end.ok_or_else(|| malformed("unexpected end of data"))?;
        let slice = &self.bytes[self.pos..end];
        self.pos = end;
        Ok(slice)
    }
    fn u8(&mut self) -> Result<u8, FileError> {
        Ok(self.take(1)?[0])
    }
    fn u16(&mut self) -> Result<u16, FileError> {
        Ok(u16::from_le_bytes(
            self.take(2)?.try_into().expect("2 bytes"),
        ))
    }
    fn i16(&mut self) -> Result<i16, FileError> {
        Ok(i16::from_le_bytes(
            self.take(2)?.try_into().expect("2 bytes"),
        ))
    }
    fn u32(&mut self) -> Result<u32, FileError> {
        Ok(u32::from_le_bytes(
            self.take(4)?.try_into().expect("4 bytes"),
        ))
    }
    fn skip(&mut self, count: usize) -> Result<(), FileError> {
        self.take(count).map(|_| ())
    }
    fn string(&mut self) -> Result<String, FileError> {
        let len = usize::from(self.u16()?);
        Ok(String::from_utf8_lossy(self.take(len)?).into_owned())
    }
    fn rest(&mut self) -> &'a [u8] {
        let slice = &self.bytes[self.pos..];
        self.pos = self.bytes.len();
        slice
    }
}

fn malformed(reason: &str) -> FileError {
    FileError::Malformed(reason.to_string())
}

/// 파일 레이어가 tessera에서 어떻게 되는지.
#[derive(Clone, Copy)]
enum LayerSlot {
    /// tessera 레이어 번호, 배경 레이어 여부.
    Kept {
        index: usize,
        background: bool,
    },
    Skipped,
}

enum CelData {
    /// 파일 색 모드 그대로의 픽셀.
    Pixels {
        x: i32,
        y: i32,
        width: u32,
        height: u32,
        data: Vec<u8>,
    },
    Linked {
        frame: usize,
    },
}

struct RawCel {
    layer: usize,
    frame: usize,
    opacity: u8,
    background: bool,
    data: CelData,
}

#[derive(Default)]
struct Parser {
    depth: u16,
    layer_opacity_valid: bool,
    transparent_index: u8,
    layers: Vec<SpriteLayer>,
    slots: Vec<LayerSlot>,
    /// 그룹 안의 레이어를 볼 때 쓰는, 단계별 조상 그룹이 모두 보이는지 여부.
    group_visible: Vec<bool>,
    cels: Vec<RawCel>,
    palette: Vec<[u8; 4]>,
    has_new_palette: bool,
    warnings: Vec<String>,
}

impl Parser {
    fn parse(mut self, bytes: &[u8]) -> Result<ReadResult, FileError> {
        let mut header = Reader::new(bytes);
        header.skip(4)?; // 파일 크기
        if header.u16()? != FILE_MAGIC {
            return Err(malformed("not an Aseprite file"));
        }
        let frame_count = usize::from(header.u16()?);
        let width = u32::from(header.u16()?);
        let height = u32::from(header.u16()?);
        self.depth = header.u16()?;
        let flags = header.u32()?;
        header.skip(2 + 4 + 4)?; // 속도(deprecated), 예약
        self.transparent_index = header.u8()?;
        validate_size(width, height)?;
        if ![DEPTH_RGBA, DEPTH_GRAYSCALE, DEPTH_INDEXED].contains(&self.depth) {
            return Err(malformed("unknown color depth"));
        }
        if frame_count == 0 {
            return Err(malformed("the file has no frames"));
        }
        self.layer_opacity_valid = flags & HEADER_FLAG_LAYER_OPACITY != 0;
        match self.depth {
            DEPTH_GRAYSCALE => self.warn("Grayscale color mode was converted to RGBA."),
            DEPTH_INDEXED => self.warn("Indexed color mode was converted to RGBA."),
            _ => {}
        }

        let mut frames = Reader::new(bytes);
        frames.pos = HEADER_LEN;
        let mut durations = Vec::with_capacity(frame_count);
        for frame in 0..frame_count {
            let start = frames.pos;
            let size = frames.u32()? as usize;
            if frames.u16()? != FRAME_MAGIC {
                return Err(malformed("bad frame header"));
            }
            let old_chunks = frames.u16()?;
            durations.push(frames.u16()?);
            frames.skip(2)?;
            let new_chunks = frames.u32()?;
            let chunk_count = if new_chunks != 0 {
                new_chunks
            } else {
                u32::from(old_chunks)
            };
            for _ in 0..chunk_count {
                let chunk_start = frames.pos;
                let chunk_size = frames.u32()? as usize;
                let kind = frames.u16()?;
                let data = chunk_size
                    .checked_sub(CHUNK_HEADER_LEN)
                    .ok_or_else(|| malformed("bad chunk size"))?;
                self.chunk(kind, frame, frames.take(data)?)?;
                frames.pos = chunk_start + chunk_size;
            }
            frames.pos = start
                .checked_add(size)
                .filter(|&end| end <= bytes.len())
                .ok_or_else(|| malformed("bad frame size"))?;
        }
        self.finish(width, height, durations)
    }

    fn warn(&mut self, message: &str) {
        if !self.warnings.iter().any(|existing| existing == message) {
            self.warnings.push(message.to_string());
        }
    }

    fn chunk(&mut self, kind: u16, frame: usize, data: &[u8]) -> Result<(), FileError> {
        let mut reader = Reader::new(data);
        match kind {
            CHUNK_LAYER => self.layer(&mut reader),
            CHUNK_CEL => self.cel(&mut reader, frame),
            CHUNK_PALETTE => self.palette(&mut reader),
            CHUNK_OLD_PALETTE if !self.has_new_palette => self.old_palette(&mut reader),
            CHUNK_TAGS => {
                if reader.u16()? > 0 {
                    self.warn("Tags are not supported and were dropped.");
                }
                Ok(())
            }
            CHUNK_SLICE => {
                self.warn("Slices are not supported and were dropped.");
                Ok(())
            }
            CHUNK_TILESET => {
                self.warn("Tilesets are not supported and were dropped.");
                Ok(())
            }
            CHUNK_EXTERNAL_FILES => {
                self.warn("External file links are not supported and were dropped.");
                Ok(())
            }
            CHUNK_USER_DATA => {
                if reader.u32()? != 0 {
                    self.warn("User data (colors, text, properties) was dropped.");
                }
                Ok(())
            }
            _ => Ok(()),
        }
    }

    fn layer(&mut self, reader: &mut Reader) -> Result<(), FileError> {
        let flags = reader.u16()?;
        let kind = reader.u16()?;
        let level = usize::from(reader.u16()?);
        reader.skip(4)?; // 기본 너비·높이
        let blend = reader.u16()?;
        let opacity = reader.u8()?;
        reader.skip(3)?;
        let name = reader.string()?;

        self.group_visible.truncate(level);
        let ancestors_visible = self.group_visible.last().copied().unwrap_or(true);
        let visible = ancestors_visible && flags & LAYER_FLAG_VISIBLE != 0;
        match kind {
            LAYER_TYPE_NORMAL => {
                if blend != BLEND_NORMAL {
                    self.warn("Layer blend modes are not supported; layers were drawn as Normal.");
                }
                let opacity = if self.layer_opacity_valid {
                    opacity
                } else {
                    OPAQUE
                };
                self.slots.push(LayerSlot::Kept {
                    index: self.layers.len(),
                    background: flags & LAYER_FLAG_BACKGROUND != 0,
                });
                self.layers.push(SpriteLayer {
                    name,
                    visible,
                    opacity,
                    locked: flags & LAYER_FLAG_EDITABLE == 0,
                });
            }
            LAYER_TYPE_GROUP => {
                self.warn("Layer groups were flattened into a single list.");
                while self.group_visible.len() < level {
                    self.group_visible.push(ancestors_visible);
                }
                self.group_visible.push(visible);
                self.slots.push(LayerSlot::Skipped);
            }
            LAYER_TYPE_TILEMAP => {
                self.warn("Tilemap layers are not supported and were dropped.");
                self.slots.push(LayerSlot::Skipped);
            }
            _ => self.slots.push(LayerSlot::Skipped),
        }
        Ok(())
    }

    fn cel(&mut self, reader: &mut Reader, frame: usize) -> Result<(), FileError> {
        let layer = usize::from(reader.u16()?);
        let x = i32::from(reader.i16()?);
        let y = i32::from(reader.i16()?);
        let opacity = reader.u8()?;
        let kind = reader.u16()?;
        let z_index = reader.i16()?;
        reader.skip(5)?;
        let Some(&LayerSlot::Kept { index, background }) = self.slots.get(layer) else {
            return Ok(());
        };
        if z_index != 0 {
            self.warn("Cel z-index ordering is not supported and was ignored.");
        }
        if opacity != OPAQUE {
            self.warn("Cel opacity was merged into pixel alpha.");
        }
        let data = match kind {
            CEL_RAW | CEL_COMPRESSED => {
                let width = u32::from(reader.u16()?);
                let height = u32::from(reader.u16()?);
                if width > MAX_CEL_SIDE || height > MAX_CEL_SIDE {
                    return Err(malformed("cel is too large"));
                }
                let len = width as usize * height as usize * self.bytes_per_pixel();
                let data = if kind == CEL_RAW {
                    reader.take(len)?.to_vec()
                } else {
                    inflate(reader.rest(), len)?
                };
                CelData::Pixels {
                    x,
                    y,
                    width,
                    height,
                    data,
                }
            }
            CEL_LINKED => {
                self.warn("Linked cels were copied into separate cels.");
                CelData::Linked {
                    frame: usize::from(reader.u16()?),
                }
            }
            _ => return Ok(()), // 타일맵 셀(타일맵 레이어는 이미 건너뜀)
        };
        self.cels.push(RawCel {
            layer: index,
            frame,
            opacity,
            background,
            data,
        });
        Ok(())
    }

    fn palette(&mut self, reader: &mut Reader) -> Result<(), FileError> {
        self.has_new_palette = true;
        let size = reader.u32()? as usize;
        let first = reader.u32()? as usize;
        let last = reader.u32()? as usize;
        reader.skip(8)?;
        if size > usize::from(u16::MAX) || first > last || last >= size {
            return Err(malformed("bad palette range"));
        }
        self.palette.resize(size, [0, 0, 0, OPAQUE]);
        for entry in &mut self.palette[first..=last] {
            let flags = reader.u16()?;
            let rgba = reader.take(4)?;
            *entry = [rgba[0], rgba[1], rgba[2], rgba[3]];
            if flags & 1 != 0 {
                reader.string()?; // 색 이름
            }
        }
        Ok(())
    }

    fn old_palette(&mut self, reader: &mut Reader) -> Result<(), FileError> {
        let packets = reader.u16()?;
        let mut index = 0usize;
        for _ in 0..packets {
            index += usize::from(reader.u8()?);
            let count = match reader.u8()? {
                0 => 256,
                n => usize::from(n),
            };
            for _ in 0..count {
                let rgb = reader.take(3)?;
                if self.palette.len() <= index {
                    self.palette.resize(index + 1, [0, 0, 0, OPAQUE]);
                }
                self.palette[index] = [rgb[0], rgb[1], rgb[2], OPAQUE];
                index += 1;
            }
        }
        Ok(())
    }

    fn bytes_per_pixel(&self) -> usize {
        usize::from(self.depth / 8)
    }

    /// 파일 색 모드의 픽셀 하나를 RGBA로 바꾼다.
    fn to_rgba(&self, pixel: &[u8], background: bool) -> [u8; 4] {
        match self.depth {
            DEPTH_RGBA => [pixel[0], pixel[1], pixel[2], pixel[3]],
            DEPTH_GRAYSCALE => [pixel[0], pixel[0], pixel[0], pixel[1]],
            _ => {
                let index = pixel[0];
                if index == self.transparent_index && !background {
                    [0, 0, 0, 0]
                } else {
                    self.palette
                        .get(usize::from(index))
                        .copied()
                        .unwrap_or([0, 0, 0, OPAQUE])
                }
            }
        }
    }

    fn finish(
        mut self,
        width: u32,
        height: u32,
        durations: Vec<u16>,
    ) -> Result<ReadResult, FileError> {
        if self.layers.is_empty() {
            self.layers.push(SpriteLayer {
                name: "Layer 1".into(),
                visible: true,
                opacity: OPAQUE,
                locked: false,
            });
        }
        let canvas_len = width as usize * height as usize * 4;
        let mut cels: Vec<SpriteCel> = Vec::new();
        for raw in &self.cels {
            let source = match &raw.data {
                CelData::Pixels { .. } => raw,
                CelData::Linked { frame } => {
                    let found = self.cels.iter().find(|other| {
                        other.layer == raw.layer
                            && other.frame == *frame
                            && matches!(other.data, CelData::Pixels { .. })
                    });
                    match found {
                        Some(other) => other,
                        None => continue,
                    }
                }
            };
            let CelData::Pixels {
                x,
                y,
                width: cel_width,
                height: cel_height,
                data,
            } = &source.data
            else {
                continue;
            };
            let mut rgba = vec![0u8; canvas_len];
            let bpp = self.bytes_per_pixel();
            for row in 0..*cel_height as i32 {
                let canvas_y = y + row;
                if canvas_y < 0 || canvas_y >= height as i32 {
                    continue;
                }
                for column in 0..*cel_width as i32 {
                    let canvas_x = x + column;
                    if canvas_x < 0 || canvas_x >= width as i32 {
                        continue;
                    }
                    let offset = (row as usize * *cel_width as usize + column as usize) * bpp;
                    let mut pixel = self.to_rgba(&data[offset..offset + bpp], source.background);
                    pixel[3] = mul_alpha(pixel[3], source.opacity);
                    let target = (canvas_y as usize * width as usize + canvas_x as usize) * 4;
                    rgba[target..target + 4].copy_from_slice(&pixel);
                }
            }
            // 같은 칸에 셀이 두 번 오면 나중 것을 쓴다.
            cels.retain(|cel| !(cel.layer == raw.layer && cel.frame == raw.frame));
            cels.push(SpriteCel {
                layer: raw.layer,
                frame: raw.frame,
                rgba,
            });
        }
        if self.palette.len() > 256 {
            self.palette.truncate(256);
            self.warn("Palette colors after the first 256 were dropped.");
        }
        let sprite = Sprite {
            width,
            height,
            layers: self.layers,
            durations,
            cels,
            palette: self.palette,
        };
        sprite.validate()?;
        Ok(ReadResult {
            sprite,
            warnings: self.warnings,
        })
    }
}

/// 알파 두 값을 곱한다(0~255 범위, 반올림).
fn mul_alpha(a: u8, b: u8) -> u8 {
    ((u32::from(a) * u32::from(b) + 127) / 255) as u8
}

/// zlib 데이터를 정확히 `len` 바이트로 푼다.
fn inflate(compressed: &[u8], len: usize) -> Result<Vec<u8>, FileError> {
    let mut data = Vec::with_capacity(len);
    ZlibDecoder::new(compressed)
        .take(len as u64)
        .read_to_end(&mut data)
        .map_err(|error| malformed(&format!("could not decompress cel: {error}")))?;
    if data.len() != len {
        return Err(malformed("cel data is shorter than its size"));
    }
    Ok(data)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sprite() -> Sprite {
        let (width, height) = (4u32, 3u32);
        let len = (width * height * 4) as usize;
        let mut first = vec![0u8; len];
        // (1, 1)과 (2, 2)만 칠한 셀. 잘라 쓰면 위치 (1, 1), 크기 2×2가 된다.
        first[(width + 1) as usize * 4..][..4].copy_from_slice(&[255, 0, 0, 255]);
        first[(2 * width + 2) as usize * 4..][..4].copy_from_slice(&[0, 0, 255, 128]);
        let mut full = vec![0u8; len];
        full.iter_mut()
            .enumerate()
            .for_each(|(i, v)| *v = if i % 4 == 3 { 255 } else { i as u8 });
        Sprite {
            width,
            height,
            layers: vec![
                SpriteLayer {
                    name: "Background".into(),
                    visible: true,
                    opacity: OPAQUE,
                    locked: false,
                },
                SpriteLayer {
                    name: "숨긴 레이어".into(),
                    visible: false,
                    opacity: 128,
                    locked: true,
                },
            ],
            durations: vec![100, 40],
            cels: vec![
                SpriteCel {
                    layer: 0,
                    frame: 0,
                    rgba: first,
                },
                SpriteCel {
                    layer: 1,
                    frame: 1,
                    rgba: full,
                },
            ],
            palette: vec![[1, 2, 3, 255], [4, 5, 6, 0]],
        }
    }

    #[test]
    fn round_trip_keeps_layers_frames_cels_and_palette() {
        let original = sprite();
        let bytes = write(&original).unwrap();
        let result = read(&bytes).unwrap();
        assert_eq!(result.sprite, original);
        assert!(result.warnings.is_empty(), "{:?}", result.warnings);
    }

    #[test]
    fn empty_cels_are_not_written() {
        let mut original = sprite();
        original.cels.push(SpriteCel {
            layer: 1,
            frame: 0,
            rgba: vec![0; original.cel_len()],
        });
        let result = read(&write(&original).unwrap()).unwrap();
        assert_eq!(result.sprite.cels.len(), 2);
    }

    #[test]
    fn header_and_frames_follow_the_spec() {
        let bytes = write(&sprite()).unwrap();
        assert_eq!(
            u32::from_le_bytes(bytes[0..4].try_into().unwrap()) as usize,
            bytes.len()
        );
        assert_eq!(u16::from_le_bytes([bytes[4], bytes[5]]), FILE_MAGIC);
        assert_eq!(u16::from_le_bytes([bytes[6], bytes[7]]), 2);
        assert_eq!(u16::from_le_bytes([bytes[132], bytes[133]]), FRAME_MAGIC);
    }

    /// 다른 구현(`aseprite-loader`)으로 읽어 레이어·프레임·픽셀이 맞는지 본다.
    #[test]
    fn another_reader_accepts_written_file() {
        use aseprite_loader::loader::{AsepriteFile, LayerSelection};
        let original = sprite();
        let bytes = write(&original).unwrap();
        let file = AsepriteFile::load(&bytes).unwrap();
        assert_eq!(file.size(), (4, 3));
        assert_eq!(file.frames().len(), 2);
        assert_eq!(file.layers().len(), 2);
        assert_eq!(file.layers()[1].name, "숨긴 레이어");
        assert_eq!(file.frames()[1].duration, 40);
        let mut target = vec![0u8; original.cel_len()];
        file.render_frame(0, &mut target, &LayerSelection::Visible)
            .unwrap();
        assert_eq!(target, original.cels[0].rgba);
    }

    #[test]
    fn indexed_pixels_use_palette_and_transparent_index() {
        let parser = Parser {
            depth: DEPTH_INDEXED,
            transparent_index: 0,
            palette: vec![[9, 9, 9, 255], [1, 2, 3, 255]],
            ..Parser::default()
        };
        assert_eq!(parser.to_rgba(&[1], false), [1, 2, 3, 255]);
        assert_eq!(parser.to_rgba(&[0], false), [0, 0, 0, 0]);
        assert_eq!(parser.to_rgba(&[0], true), [9, 9, 9, 255]);
    }

    #[test]
    fn truncated_and_foreign_files_are_rejected() {
        let bytes = write(&sprite()).unwrap();
        assert!(read(&bytes[..bytes.len() - 10]).is_err());
        assert!(read(&[0u8; 200]).is_err());
        assert!(read(&[]).is_err());
    }

    /// Aseprite가 만든 파일을 읽고 다시 써 본다. 실행: `TESSERA_ASE_DIR=<폴더> cargo test -- --ignored`
    #[test]
    #[ignore]
    fn reads_files_from_directory() {
        use std::path::Path;
        let dir = std::env::var("TESSERA_ASE_DIR").expect("set TESSERA_ASE_DIR");
        for entry in std::fs::read_dir(dir).unwrap() {
            let path = entry.unwrap().path();
            let ext = path.extension().and_then(|e| e.to_str()).unwrap_or("");
            if ext != "aseprite" && ext != "ase" {
                continue;
            }
            let bytes = std::fs::read(&path).unwrap();
            match read(&bytes) {
                Ok(result) => {
                    // 다 투명한 셀은 저장할 때 빠지므로 비교에서 뺀다.
                    let mut expected = result.sprite.clone();
                    expected
                        .cels
                        .retain(|cel| cel.rgba.chunks(4).any(|p| p[3] != 0));
                    let written = write(&result.sprite).unwrap();
                    // 다시 쓴 파일을 Aseprite로 열어 보려면 `TESSERA_ASE_OUT=<폴더>`를 준다.
                    if let Ok(out) = std::env::var("TESSERA_ASE_OUT") {
                        std::fs::write(Path::new(&out).join(path.file_name().unwrap()), &written)
                            .unwrap();
                    }
                    let again = read(&written).unwrap();
                    assert_eq!(again.sprite, expected, "{}", path.display());
                    println!(
                        "ok   {} {}x{} layers={} frames={} warnings={:?}",
                        path.display(),
                        result.sprite.width,
                        result.sprite.height,
                        result.sprite.layers.len(),
                        result.sprite.durations.len(),
                        result.warnings
                    );
                }
                Err(error) => println!("fail {} {error}", path.display()),
            }
        }
    }
}
