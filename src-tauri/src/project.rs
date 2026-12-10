//! 프로젝트(폴더) 열기: 폴더 안 그림 파일 목록과 바깥 변경 감시.
//!
//! 에이전트가 CLI로 파일을 고치면 감시가 화면 쪽에 `folder-changed`(바뀐 경로 목록)로 알리고,
//! 화면 쪽(`src/editor/editor.ts`)이 목록을 새로 읽고 열린 탭을 다시 읽는다.

use std::path::Path;
use std::sync::Mutex;
use std::time::{Duration, UNIX_EPOCH};

use notify_debouncer_mini::notify::{RecommendedWatcher, RecursiveMode};
use notify_debouncer_mini::{DebounceEventResult, DebouncedEventBatch, Debouncer, new_debouncer};
use tauri::{AppHandle, Emitter, Manager};

const EVENT: &str = "folder-changed";
/// 저장 한 번(임시 파일 쓰기 → 이름 바꾸기)이 여러 알림을 내므로 모았다가 한 번에 보낸다.
const DEBOUNCE: Duration = Duration::from_millis(250);
/// 목록에 담는 최대 항목 수. 실수로 큰 폴더(드라이브 전체 등)를 열어도 멈추지 않게 한다.
const MAX_ENTRIES: usize = 5000;
/// 목록에 넣을 그림 파일 확장자(소문자). 화면 쪽 열기 대화상자와 같다.
const EXTENSIONS: [&str; 7] = ["aseprite", "ase", "png", "gif", "bmp", "jpg", "jpeg"];
/// 그림이 있을 리 없고 커서 목록만 느리게 하는 폴더.
const SKIPPED_DIRS: [&str; 2] = ["node_modules", "target"];

#[derive(serde::Serialize, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Entry {
    /// 전체 경로.
    path: String,
    /// 폴더 기준 경로. 구분자는 `/`.
    relative: String,
    is_dir: bool,
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Listing {
    entries: Vec<Entry>,
    /// 항목이 너무 많아 뒤를 버렸다.
    truncated: bool,
}

#[derive(Default)]
pub struct WatchState(Mutex<Option<Debouncer<RecommendedWatcher>>>);

/// 폴더 안의 하위 폴더와 그림 파일. 숨김(`.`으로 시작) 항목은 뺀다. 폴더 다음 파일, 이름 순이다.
pub fn list(root: &Path) -> Result<Listing, String> {
    if !root.is_dir() {
        return Err(format!("{} is not a folder", root.display()));
    }
    let mut entries = Vec::new();
    let truncated = walk(root, root, &mut entries)?;
    Ok(Listing { entries, truncated })
}

/// 모두 담았으면 `false`, 최대 수에 걸려 멈췄으면 `true`.
fn walk(root: &Path, dir: &Path, entries: &mut Vec<Entry>) -> Result<bool, String> {
    let read = std::fs::read_dir(dir).map_err(|error| format!("{}: {error}", dir.display()))?;
    let mut dirs = Vec::new();
    let mut files = Vec::new();
    for item in read.flatten() {
        let name = item.file_name().to_string_lossy().into_owned();
        if name.starts_with('.') {
            continue;
        }
        let Ok(kind) = item.file_type() else { continue };
        if kind.is_dir() {
            if !SKIPPED_DIRS.contains(&name.as_str()) {
                dirs.push(item.path());
            }
        } else if is_image(&name) {
            files.push(item.path());
        }
    }
    dirs.sort_by_key(|path| sort_key(path));
    files.sort_by_key(|path| sort_key(path));
    for path in dirs {
        if entries.len() >= MAX_ENTRIES {
            return Ok(true);
        }
        entries.push(entry(root, &path, true));
        // 읽을 수 없는 하위 폴더(권한 등)는 비워 두고 넘어간다.
        if walk(root, &path, entries).unwrap_or(false) {
            return Ok(true);
        }
    }
    for path in files {
        if entries.len() >= MAX_ENTRIES {
            return Ok(true);
        }
        entries.push(entry(root, &path, false));
    }
    Ok(false)
}

fn is_image(name: &str) -> bool {
    Path::new(name)
        .extension()
        .and_then(|extension| extension.to_str())
        .is_some_and(|extension| EXTENSIONS.contains(&extension.to_ascii_lowercase().as_str()))
}

fn sort_key(path: &Path) -> String {
    path.file_name()
        .map(|name| name.to_string_lossy().to_lowercase())
        .unwrap_or_default()
}

fn entry(root: &Path, path: &Path, is_dir: bool) -> Entry {
    let relative = path
        .strip_prefix(root)
        .unwrap_or(path)
        .components()
        .map(|part| part.as_os_str().to_string_lossy())
        .collect::<Vec<_>>()
        .join("/");
    Entry {
        path: path.display().to_string(),
        relative,
        is_dir,
    }
}

/// 폴더 감시를 시작한다. 전에 보던 폴더의 감시는 끝낸다.
pub fn watch(app: &AppHandle, root: &Path) -> Result<(), String> {
    let state = app.state::<WatchState>();
    let mut current = state.0.lock().map_err(|error| error.to_string())?;
    // 새 감시를 만들기 전에 이전 것을 내려 같은 알림이 두 번 오지 않게 한다.
    *current = None;
    let handle = app.clone();
    let mut debouncer = new_debouncer(DEBOUNCE, move |result: DebounceEventResult| {
        // 빈 목록은 "놓친 알림이 있으니 전부 다시 보라"는 뜻이다.
        let paths: Vec<String> = match result {
            Ok(DebouncedEventBatch::Events(events)) => events
                .into_iter()
                .map(|event| event.path.display().to_string())
                .collect(),
            Ok(DebouncedEventBatch::Rescan) => Vec::new(),
            _ => return,
        };
        let _ = handle.emit_to("main", EVENT, paths);
    })
    .map_err(|error| error.to_string())?;
    debouncer
        .watcher()
        .watch(root, RecursiveMode::Recursive)
        .map_err(|error| format!("{}: {error}", root.display()))?;
    *current = Some(debouncer);
    Ok(())
}

/// 파일이 바뀌었는지 가리는 표시(수정 시각과 크기). 파일이 없으면 `None`.
/// 앱이 저장해서 생긴 알림을 바깥 변경과 구분하는 데 쓴다.
pub fn stamp(path: &Path) -> Option<String> {
    let meta = std::fs::metadata(path).ok()?;
    let modified = meta
        .modified()
        .ok()?
        .duration_since(UNIX_EPOCH)
        .ok()?
        .as_nanos();
    Some(format!("{modified}:{}", meta.len()))
}

/// 파일이나 폴더의 이름을 바꾼다. 같은 이름이 이미 있으면 덮어쓰지 않고 실패한다.
pub fn rename(from: &Path, to: &Path) -> Result<(), String> {
    if !from.exists() {
        return Err(format!("{} does not exist", from.display()));
    }
    // Windows는 대소문자만 바꾸는 이름을 같은 파일로 본다. 그때는 그대로 바꾼다.
    let same_file = from.to_string_lossy().to_lowercase() == to.to_string_lossy().to_lowercase();
    if to.exists() && !same_file {
        return Err(format!("{} already exists", to.display()));
    }
    std::fs::rename(from, to).map_err(|error| format!("{}: {error}", from.display()))
}

/// 새 폴더를 만든다. 이미 있으면 실패한다.
pub fn create_folder(path: &Path) -> Result<(), String> {
    std::fs::create_dir(path).map_err(|error| format!("{}: {error}", path.display()))
}

/// 휴지통으로 옮긴다(영구 삭제가 아니라 되살릴 수 있다).
pub fn move_to_trash(path: &Path) -> Result<(), String> {
    trash::delete(path).map_err(|error| format!("{}: {error}", path.display()))
}

/// 파일 탐색기에서 그 항목을 골라 보여 준다.
pub fn reveal(path: &Path) -> Result<(), String> {
    #[cfg(windows)]
    {
        // `/select,`와 경로를 한 인자로 넘겨야 탐색기가 공백 있는 경로를 제대로 읽는다.
        use std::os::windows::process::CommandExt;
        std::process::Command::new("explorer.exe")
            .raw_arg(format!("/select,\"{}\"", path.display()))
            .spawn()
            .map(|_| ())
            .map_err(|error| error.to_string())
    }
    #[cfg(not(windows))]
    {
        let folder = path.parent().unwrap_or(path);
        std::process::Command::new(if cfg!(target_os = "macos") {
            "open"
        } else {
            "xdg-open"
        })
        .arg(folder)
        .spawn()
        .map(|_| ())
        .map_err(|error| error.to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn renames_without_overwriting() {
        let root = std::env::temp_dir().join(format!("tessera-rename-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        std::fs::create_dir_all(&root).unwrap();
        std::fs::write(root.join("a.png"), b"a").unwrap();
        std::fs::write(root.join("b.png"), b"b").unwrap();
        assert!(rename(&root.join("a.png"), &root.join("b.png")).is_err());
        assert_eq!(std::fs::read(root.join("b.png")).unwrap(), b"b");
        rename(&root.join("a.png"), &root.join("c.png")).unwrap();
        assert!(!root.join("a.png").exists());
        rename(&root.join("c.png"), &root.join("C.png")).unwrap();
        create_folder(&root.join("new")).unwrap();
        assert!(create_folder(&root.join("new")).is_err());
        std::fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn lists_folders_first_and_only_images() {
        let root = std::env::temp_dir().join(format!("tessera-project-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        for dir in ["b", "a/inner", ".hidden", "node_modules"] {
            std::fs::create_dir_all(root.join(dir)).unwrap();
        }
        for file in [
            "z.png",
            "A.aseprite",
            "notes.txt",
            "a/inner/c.PNG",
            ".hidden/x.png",
            "node_modules/y.png",
        ] {
            std::fs::write(root.join(file), b"x").unwrap();
        }
        let listing = list(&root).unwrap();
        let names: Vec<_> = listing
            .entries
            .iter()
            .map(|entry| (entry.relative.as_str(), entry.is_dir))
            .collect();
        assert_eq!(
            names,
            [
                ("a", true),
                ("a/inner", true),
                ("a/inner/c.PNG", false),
                ("b", true),
                ("A.aseprite", false),
                ("z.png", false),
            ]
        );
        assert!(!listing.truncated);
        assert!(stamp(&root.join("z.png")).is_some());
        assert!(stamp(&root.join("missing.png")).is_none());
        std::fs::remove_dir_all(&root).unwrap();
    }
}
