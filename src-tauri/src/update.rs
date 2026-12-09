//! 빌드한 소스 폴더에서 다시 빌드해 설치하는 업데이트. 혼자 쓰는 앱이라 Tauri updater(서명 키,
//! 릴리즈 서버, 버전 올리기) 대신, `build.rs`가 새긴 커밋과 저장소 HEAD를 비교해 알리고
//! `scripts/install.ps1`을 새 콘솔 창에서 실행해 설치한다. Pumpkin Desk와 같은 방식이다.

use std::path::{Path, PathBuf};
use std::process::{Child, Command};
use std::sync::Mutex;

use serde::{Deserialize, Serialize};

const BUILD_COMMIT: &str = env!("TESSERA_BUILD_COMMIT");
const BUILD_DIRTY: &str = env!("TESSERA_BUILD_DIRTY");
const INSTALL_SCRIPT: &str = "scripts/install.ps1";

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateStatus {
    /// 실행 중인 앱을 빌드한 커밋. 빌드할 때 git이 없었으면 빈 문자열.
    pub build_commit: String,
    /// 이 빌드에 들어간 커밋 안 된 변경 수.
    pub build_dirty: usize,
    /// 소스 폴더의 HEAD. 폴더나 저장소가 없으면 `None`.
    pub head_commit: Option<String>,
    /// HEAD가 빌드 커밋과 다르다.
    pub available: bool,
    /// 빌드에 없는 HEAD 쪽 커밋 수. 빌드 커밋이 HEAD 이력에 없으면(리베이스 등) `None`.
    pub ahead: Option<usize>,
    /// 지금 소스 폴더의 커밋 안 된 변경 수. 다음 빌드에도 들어간다.
    pub dirty: usize,
    /// 설치한(릴리스) 앱이고 소스 폴더에 설치 스크립트가 있다.
    pub can_install: bool,
    /// 마지막 설치 결과. 스크립트가 남긴다.
    pub last_install: Option<LastInstall>,
}

/// `scripts/install.ps1 -ResultFile`이 남기는 결과.
#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LastInstall {
    pub ok: bool,
    pub message: String,
    pub commit: String,
    /// 유닉스 시각(ms).
    pub finished_at: u64,
}

/// 프로젝트 폴더: 컴파일할 때의 `src-tauri` 상위 폴더.
fn source_root() -> PathBuf {
    let manifest = Path::new(env!("CARGO_MANIFEST_DIR"));
    manifest.parent().unwrap_or(manifest).to_path_buf()
}

/// git이 무시하고 다시 빌드해도 남는 `target/` 아래에 둔다.
fn result_file() -> PathBuf {
    source_root()
        .join("src-tauri")
        .join("target")
        .join("install-result.json")
}

fn last_install() -> Option<LastInstall> {
    let text = std::fs::read_to_string(result_file()).ok()?;
    serde_json::from_str(text.trim_start_matches('\u{feff}')).ok()
}

pub fn status() -> UpdateStatus {
    let root = source_root();
    let head = git(&root, &["rev-parse", "HEAD"]);
    let build = (!BUILD_COMMIT.is_empty()).then_some(BUILD_COMMIT);
    let ahead = match (&head, build) {
        (Some(head), Some(build)) => commits_ahead(&root, head, build),
        _ => None,
    };
    UpdateStatus {
        build_commit: BUILD_COMMIT.to_string(),
        build_dirty: BUILD_DIRTY.parse().unwrap_or(0),
        available: matches!((&head, build), (Some(h), Some(b)) if h != b),
        head_commit: head,
        ahead,
        dirty: git(&root, &["status", "--porcelain"])
            .map(|out| out.lines().count())
            .unwrap_or(0),
        can_install: !cfg!(debug_assertions) && root.join(INSTALL_SCRIPT).is_file(),
        last_install: last_install(),
    }
}

/// `build`에서 `head`까지의 커밋 수. `build`가 `head`의 조상이 아니면 `None`.
fn commits_ahead(root: &Path, head: &str, build: &str) -> Option<usize> {
    if head == build {
        return Some(0);
    }
    git_ok(root, &["merge-base", "--is-ancestor", build, head]).then_some(())?;
    git(root, &["rev-list", "--count", &format!("{build}..{head}")])?
        .parse()
        .ok()
}

fn git_command(root: &Path, args: &[&str]) -> Command {
    let mut command = Command::new("git");
    command.arg("-C").arg(root).args(args);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        // 창 없는 앱에서 git을 부를 때 콘솔 창이 깜빡이지 않게 한다.
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        command.creation_flags(CREATE_NO_WINDOW);
    }
    command
}

/// 성공한 git 명령의 출력. git이 없거나 실패하면 `None`.
fn git(root: &Path, args: &[&str]) -> Option<String> {
    let out = git_command(root, args).output().ok()?;
    out.status
        .success()
        .then(|| String::from_utf8_lossy(&out.stdout).trim().to_string())
}

fn git_ok(root: &Path, args: &[&str]) -> bool {
    git_command(root, args)
        .output()
        .is_ok_and(|out| out.status.success())
}

/// 이 앱이 띄운 설치 창. 두 번 눌러 빌드가 둘 뜨지 않게 한다.
static RUNNING: Mutex<Option<Child>> = Mutex::new(None);

/// 설치 스크립트를 새 콘솔 창에서 실행한다. 스크립트는 빌드를 마치면 이 앱에 닫기를 요청하고
/// (저장 확인을 거친다), 앱이 닫히면 설치한 뒤 새 앱을 띄운다.
pub fn start_install() -> Result<(), String> {
    if cfg!(debug_assertions) {
        return Err(
            "Updates run from the installed app. In development, run `npm run install-app` in a terminal."
                .into(),
        );
    }
    let script = source_root().join(INSTALL_SCRIPT);
    if !script.is_file() {
        return Err(format!("Install script not found: {}", script.display()));
    }
    let mut running = RUNNING.lock().unwrap_or_else(|e| e.into_inner());
    if running
        .as_mut()
        .is_some_and(|child| matches!(child.try_wait(), Ok(None)))
    {
        return Err("A build is already running.".into());
    }
    *running = Some(spawn_console(&script)?);
    Ok(())
}

#[cfg(windows)]
fn spawn_console(script: &Path) -> Result<Child, String> {
    use std::os::windows::process::CommandExt;
    const CREATE_NEW_CONSOLE: u32 = 0x0000_0010;

    Command::new("powershell.exe")
        .args(["-NoProfile", "-ExecutionPolicy", "Bypass", "-File"])
        .arg(script)
        .arg("-FromApp")
        .arg("-ResultFile")
        .arg(result_file())
        .current_dir(source_root())
        .creation_flags(CREATE_NEW_CONSOLE)
        .spawn()
        .map_err(|e| format!("Could not run the install script: {e}"))
}

#[cfg(not(windows))]
fn spawn_console(_script: &Path) -> Result<Child, String> {
    Err("Installing from the app works on Windows only.".into())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn source_root_is_project_folder() {
        assert!(source_root().join("src-tauri").join("Cargo.toml").is_file());
    }

    #[test]
    fn status_reads_this_repository() {
        let status = status();
        assert!(status.head_commit.is_some());
        assert!(!status.can_install, "debug builds never install");
    }
}
