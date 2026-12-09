//! 실행 인자. `npm run tauri dev -- -- --canvas 256 --bench`처럼 넘긴다.

use serde::Serialize;

use crate::file::MAX_IMAGE_SIDE;

pub const USAGE: &str =
    "usage: tessera [<file or folder>] [--canvas <size>] [--zoom <n>] [--bench] [--noise]";

/// 화면 쪽이 시작할 때 읽는 설정. 값이 없으면 화면 쪽 기본값을 쓴다.
#[derive(Debug, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StartupOptions {
    pub canvas_size: Option<u32>,
    pub zoom: Option<u32>,
    /// 자동 획으로 성능을 재고 결과를 출력한 뒤 끝낸다.
    pub bench: bool,
    /// 캔버스를 노이즈로 채운다. 성능 측정용.
    pub noise: bool,
    /// 시작할 때 열 파일이나 폴더(프로젝트).
    pub open: Option<String>,
}

pub fn parse(args: impl IntoIterator<Item = String>) -> Result<StartupOptions, String> {
    let mut options = StartupOptions::default();
    let mut args = args.into_iter();
    while let Some(arg) = args.next() {
        match arg.as_str() {
            "--canvas" => {
                let size = number(&arg, args.next())?;
                if !(1..=MAX_IMAGE_SIDE).contains(&size) {
                    return Err(format!("--canvas must be 1 to {MAX_IMAGE_SIDE}"));
                }
                options.canvas_size = Some(size);
            }
            "--zoom" => options.zoom = Some(number(&arg, args.next())?),
            "--bench" => options.bench = true,
            "--noise" => options.noise = true,
            other if other.starts_with("--") => return Err(format!("unknown argument: {other}")),
            _ if options.open.is_some() => return Err("give one file or folder".into()),
            _ => options.open = Some(arg),
        }
    }
    Ok(options)
}

fn number(flag: &str, value: Option<String>) -> Result<u32, String> {
    value
        .and_then(|value| value.parse().ok())
        .ok_or_else(|| format!("{flag} needs a positive number"))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn args(list: &[&str]) -> Vec<String> {
        list.iter().map(|arg| arg.to_string()).collect()
    }

    #[test]
    fn parses_all_flags() {
        let options = parse(args(&[
            "--canvas", "256", "--zoom", "3", "--bench", "--noise",
        ]));
        assert_eq!(
            options,
            Ok(StartupOptions {
                canvas_size: Some(256),
                zoom: Some(3),
                bench: true,
                noise: true,
                open: None,
            })
        );
    }

    #[test]
    fn rejects_bad_values() {
        assert!(parse(args(&["--canvas", "0"])).is_err());
        assert!(parse(args(&["--canvas"])).is_err());
        assert!(parse(args(&["--zoom", "x"])).is_err());
        assert!(parse(args(&["--what"])).is_err());
        assert!(parse(args(&["a.png", "b.png"])).is_err());
    }

    #[test]
    fn takes_one_path_to_open() {
        let options = parse(args(&["C:/art/game", "--zoom", "2"])).unwrap();
        assert_eq!(options.open.as_deref(), Some("C:/art/game"));
    }
}
