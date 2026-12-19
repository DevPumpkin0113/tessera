mod aseprite;
mod clipboard;
mod dev_build;
mod file;
pub mod io_tool;
mod live;
mod options;
mod project;
mod sprite;

use std::path::PathBuf;

use tauri::Manager;
use tauri::ipc::{InvokeBody, Request, Response};

use options::StartupOptions;

/// `save_png` 요청 본문의 앞부분: 경로 길이, 너비, 높이(각 u32 리틀 엔디언).
const SAVE_HEADER_LEN: usize = 12;

#[tauri::command]
fn startup_options() -> Result<StartupOptions, String> {
    options::parse(std::env::args().skip(1))
        .map_err(|message| format!("{message}\n{}", options::USAGE))
}

/// 이미지를 읽어 `[너비 u32][높이 u32][RGBA 바이트]`로 돌려준다. JSON을 거치지 않게 바이트로 보낸다.
#[tauri::command]
fn load_image(path: PathBuf) -> Result<Response, String> {
    let image = file::load_image(&path).map_err(|error| error.to_string())?;
    Ok(Response::new(image_bytes(&image)))
}

fn image_bytes(image: &file::RgbaImage) -> Vec<u8> {
    let mut bytes = Vec::with_capacity(8 + image.rgba.len());
    bytes.extend_from_slice(&image.width.to_le_bytes());
    bytes.extend_from_slice(&image.height.to_le_bytes());
    bytes.extend_from_slice(&image.rgba);
    bytes
}

/// 시스템 클립보드의 그림을 `load_image`와 같은 모양으로 돌려준다. 그림이 없으면 빈 바이트.
// 클립보드는 메인 스레드에서 다루면 막힐 수 있어(플러그인 문서) async 명령으로 다른 스레드에서 돈다.
#[tauri::command]
async fn read_clipboard_image() -> Result<Response, String> {
    let image = clipboard::read_image()?;
    Ok(Response::new(
        image.as_ref().map(image_bytes).unwrap_or_default(),
    ))
}

/// 본문: `[너비 u32][높이 u32][RGBA 바이트]`. 시스템 클립보드에 그림으로 올린다.
#[tauri::command]
async fn write_clipboard_image(request: Request<'_>) -> Result<(), String> {
    let InvokeBody::Raw(body) = request.body() else {
        return Err("write_clipboard_image expects raw bytes".into());
    };
    let field = |index: usize| -> Result<u32, String> {
        let bytes = body
            .get(index * 4..index * 4 + 4)
            .ok_or("malformed image")?;
        Ok(u32::from_le_bytes(bytes.try_into().expect("4-byte field")))
    };
    clipboard::write_image(field(0)?, field(1)?, &body[8..])
}

/// 본문: `[경로 길이 u32][너비 u32][높이 u32][경로 UTF-8][RGBA 바이트]`.
#[tauri::command]
fn save_png(request: Request<'_>) -> Result<(), String> {
    let InvokeBody::Raw(body) = request.body() else {
        return Err("save_png expects raw bytes".into());
    };
    let (path, width, height, rgba) = parse_save_body(body)?;
    file::save_png(&path, width, height, rgba).map_err(|error| error.to_string())
}

/// .aseprite 파일을 읽어 스프라이트 묶음(`sprite.rs`)으로 돌려준다.
#[tauri::command]
fn load_sprite(path: PathBuf) -> Result<Response, String> {
    let bytes = std::fs::read(&path).map_err(|error| error.to_string())?;
    let result = aseprite::read(&bytes).map_err(|error| error.to_string())?;
    Ok(Response::new(sprite::encode_package(
        &result.sprite,
        &result.warnings,
    )))
}

/// 본문: 저장 경로가 든 스프라이트 묶음(`sprite.rs`). .aseprite로 저장한다.
#[tauri::command]
fn save_sprite(request: Request<'_>) -> Result<(), String> {
    let InvokeBody::Raw(body) = request.body() else {
        return Err("save_sprite expects raw bytes".into());
    };
    let save = || -> Result<(), file::FileError> {
        let (path, sprite) = sprite::decode_save_package(body)?;
        file::write_atomically(&PathBuf::from(path), &aseprite::write(&sprite)?)
    };
    save().map_err(|error| error.to_string())
}

fn parse_save_body(body: &[u8]) -> Result<(PathBuf, u32, u32, &[u8]), String> {
    let malformed = || "malformed save request".to_string();
    let header = body.get(..SAVE_HEADER_LEN).ok_or_else(malformed)?;
    let field = |index: usize| {
        let start = index * 4;
        u32::from_le_bytes(header[start..start + 4].try_into().expect("4-byte field"))
    };
    let (path_len, width, height) = (field(0) as usize, field(1), field(2));
    let rest = &body[SAVE_HEADER_LEN..];
    let path_bytes = rest.get(..path_len).ok_or_else(malformed)?;
    let path = std::str::from_utf8(path_bytes).map_err(|_| malformed())?;
    Ok((PathBuf::from(path), width, height, &rest[path_len..]))
}

/// 앱 설정 폴더(`%APPDATA%/com.tessera.editor/`)에 두는 사용자 파일.
/// 단축키(`keymap.json`)는 사용자가 직접 고치는 파일이라 읽기만 하고,
/// 설정(`settings.json`)은 화면에서 바꾼 값을 앱이 쓴다.
const READABLE_CONFIG_FILES: [&str; 2] = ["keymap.json", "settings.json"];
const WRITABLE_CONFIG_FILES: [&str; 1] = ["settings.json"];

/// 설정 파일 내용과 경로. 파일이 없으면 내용은 `None`이다. 해석은 화면 쪽이 한다.
#[derive(serde::Serialize)]
struct ConfigFile {
    path: String,
    contents: Option<String>,
}

fn config_path(app: &tauri::AppHandle, name: &str, allowed: &[&str]) -> Result<PathBuf, String> {
    if !allowed.contains(&name) {
        return Err(format!("unknown config file: {name}"));
    }
    Ok(app
        .path()
        .app_config_dir()
        .map_err(|error| error.to_string())?
        .join(name))
}

#[tauri::command]
fn read_config(app: tauri::AppHandle, name: String) -> Result<ConfigFile, String> {
    let path = config_path(&app, &name, &READABLE_CONFIG_FILES)?;
    let contents = match std::fs::read_to_string(&path) {
        Ok(text) => Some(text),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => None,
        Err(error) => return Err(format!("{}: {error}", path.display())),
    };
    Ok(ConfigFile {
        path: path.display().to_string(),
        contents,
    })
}

#[tauri::command]
fn write_config(app: tauri::AppHandle, name: String, contents: String) -> Result<(), String> {
    let path = config_path(&app, &name, &WRITABLE_CONFIG_FILES)?;
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir).map_err(|error| format!("{}: {error}", dir.display()))?;
    }
    file::write_atomically(&path, contents.as_bytes())
        .map_err(|error| format!("{}: {error}", path.display()))
}

/// 이 앱을 빌드한 커밋(`build.rs`). 설정 화면에 버전과 함께 보인다.
#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct BuildInfo {
    /// 빌드할 때 git이 없었으면 빈 문자열.
    commit: &'static str,
    /// 이 빌드에 들어간 커밋 안 된 변경 수.
    dirty: usize,
}

#[tauri::command]
fn build_info() -> BuildInfo {
    BuildInfo {
        commit: env!("TESSERA_BUILD_COMMIT"),
        dirty: env!("TESSERA_BUILD_DIRTY").parse().unwrap_or(0),
    }
}

#[tauri::command]
fn list_folder(path: PathBuf) -> Result<project::Listing, String> {
    project::list(&path)
}

#[tauri::command]
fn watch_folder(app: tauri::AppHandle, path: PathBuf) -> Result<(), String> {
    project::watch(&app, &path)
}

#[tauri::command]
fn file_stamp(path: PathBuf) -> Option<String> {
    project::stamp(&path)
}

#[tauri::command]
fn rename_path(from: PathBuf, to: PathBuf) -> Result<(), String> {
    project::rename(&from, &to)
}

#[tauri::command]
fn create_folder(path: PathBuf) -> Result<(), String> {
    project::create_folder(&path)
}

#[tauri::command]
fn trash_path(path: PathBuf) -> Result<(), String> {
    project::move_to_trash(&path)
}

#[tauri::command]
fn reveal_path(path: PathBuf) -> Result<(), String> {
    project::reveal(&path)
}

/// `--bench` 결과를 터미널에 출력하고 앱을 끝낸다.
#[tauri::command]
fn finish_bench(app: tauri::AppHandle, report: String) {
    println!("{report}");
    app.exit(0);
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(project::WatchState::default())
        .setup(|app| {
            if cfg!(debug_assertions) {
                dev_build::mark_window(app);
            }
            // 에이전트 연결이 안 돼도 편집기는 쓸 수 있어야 하므로 알리기만 한다.
            if let Err(error) = live::start(app.handle()) {
                eprintln!("live server not started: {error}");
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            startup_options,
            load_image,
            read_clipboard_image,
            write_clipboard_image,
            save_png,
            load_sprite,
            save_sprite,
            read_config,
            write_config,
            finish_bench,
            build_info,
            live::live_reply,
            list_folder,
            watch_folder,
            file_stamp,
            rename_path,
            create_folder,
            trash_path,
            reveal_path
        ])
        // 메인 창이 닫히면 미리보기 창이 남아 있어도 앱을 끝낸다(저장 확인은 메인 창이 이미 거쳤다).
        .on_window_event(|window, event| {
            if window.label() == "main" && matches!(event, tauri::WindowEvent::Destroyed) {
                window.app_handle().exit(0);
            }
        })
        .build(tauri::generate_context!())
        .expect("error while building tessera")
        .run(|app, event| {
            if let tauri::RunEvent::Exit = event {
                live::stop(app);
            }
        });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn save_body_splits_path_size_and_pixels() {
        let path = "C:/그림/a.png";
        let mut body = Vec::new();
        body.extend_from_slice(&(path.len() as u32).to_le_bytes());
        body.extend_from_slice(&2u32.to_le_bytes());
        body.extend_from_slice(&1u32.to_le_bytes());
        body.extend_from_slice(path.as_bytes());
        body.extend_from_slice(&[1, 2, 3, 4, 5, 6, 7, 8]);
        let (parsed, width, height, rgba) = parse_save_body(&body).unwrap();
        assert_eq!(parsed, PathBuf::from(path));
        assert_eq!((width, height), (2, 1));
        assert_eq!(rgba, &[1, 2, 3, 4, 5, 6, 7, 8]);
    }

    #[test]
    fn truncated_save_body_is_rejected() {
        assert!(parse_save_body(&[0; 4]).is_err());
        let mut body = vec![0; SAVE_HEADER_LEN];
        body[0] = 10;
        assert!(parse_save_body(&body).is_err());
    }
}
