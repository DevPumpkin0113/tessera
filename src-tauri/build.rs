use std::process::Command;

fn main() {
    record_build_commit();
    tauri_build::build()
}

/// 앱을 빌드한 커밋을 새긴다. 실행 중인 앱이 소스 폴더의 HEAD와 비교해 업데이트를 알린다
/// (`src/update.rs`). `scripts/install.ps1`은 환경 변수로 값을 넘기고, 그냥 빌드하면 여기서 git에 묻는다.
fn record_build_commit() {
    println!("cargo:rerun-if-env-changed=TESSERA_BUILD_COMMIT");
    println!("cargo:rerun-if-env-changed=TESSERA_BUILD_DIRTY");
    for path in ["../.git/HEAD", "../.git/index", "../.git/refs/heads"] {
        println!("cargo:rerun-if-changed={path}");
    }

    let commit = env_or("TESSERA_BUILD_COMMIT", || git(&["rev-parse", "HEAD"]));
    let dirty = env_or("TESSERA_BUILD_DIRTY", || {
        git(&["status", "--porcelain"]).map(|out| out.lines().count().to_string())
    });
    println!(
        "cargo:rustc-env=TESSERA_BUILD_COMMIT={}",
        commit.unwrap_or_default()
    );
    println!(
        "cargo:rustc-env=TESSERA_BUILD_DIRTY={}",
        dirty.unwrap_or_else(|| "0".to_string())
    );
}

fn env_or(name: &str, fallback: impl FnOnce() -> Option<String>) -> Option<String> {
    std::env::var(name)
        .ok()
        .filter(|value| !value.is_empty())
        .or_else(fallback)
}

/// 프로젝트 폴더에서 실행한 git 출력. git이 없거나 실패하면 `None`.
fn git(args: &[&str]) -> Option<String> {
    let out = Command::new("git")
        .args(args)
        .current_dir("..")
        .output()
        .ok()?;
    out.status
        .success()
        .then(|| String::from_utf8_lossy(&out.stdout).trim().to_string())
}
