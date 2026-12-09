mod canvas;
mod editor;
mod stats;
mod stress;
mod theme;

use std::time::Duration;

use gpui::{App, Bounds, TitlebarOptions, WindowBounds, WindowOptions, prelude::*, px, size};
use gpui_kit::component::{Theme, ThemeMode};

use editor::{Editor, EditorOptions};
use stress::BenchPlan;
use tessera_core::MAX_IMAGE_SIDE;

const APP_NAME: &str = "tessera";
const DEFAULT_CANVAS_SIZE: u32 = 32;
const DEFAULT_ZOOM: u32 = 16;
const BENCH_PHASE: Duration = Duration::from_secs(5);

fn main() {
    let options = match parse_args(std::env::args().skip(1)) {
        Ok(options) => options,
        Err(message) => {
            eprintln!(
                "{message}\nusage: tessera [--canvas <size>] [--zoom <n>] [--bench] [--noise]"
            );
            std::process::exit(2);
        }
    };

    // `Assets`는 gpui-kit 컴포넌트가 그리는 아이콘이다. 없으면 아이콘이 비어 보인다.
    gpui_kit::application()
        .with_assets(gpui_kit::assets::Assets)
        .run(move |cx: &mut App| {
            gpui_kit::init(cx);
            Theme::change(ThemeMode::Dark, None, cx);
            let bounds = Bounds::centered(None, size(px(1100.0), px(760.0)), cx);
            // 실제 제목은 편집기가 파일 이름을 붙여 다시 정한다.
            let title = if cfg!(debug_assertions) {
                format!("{APP_NAME} (dev)")
            } else {
                APP_NAME.to_string()
            };
            gpui_kit::open_window(
                WindowOptions {
                    window_bounds: Some(WindowBounds::Windowed(bounds)),
                    titlebar: Some(TitlebarOptions {
                        title: Some(title.into()),
                        ..Default::default()
                    }),
                    focus: true,
                    ..Default::default()
                },
                cx,
                move |window, cx| cx.new(|cx| Editor::new(options, window, cx)),
            )
            .detach_and_log_err(cx);
            cx.on_window_closed(|cx, _| cx.quit()).detach();
            cx.activate(true);
        });
}

fn parse_args(mut args: impl Iterator<Item = String>) -> Result<EditorOptions, String> {
    let mut options = EditorOptions {
        canvas_size: DEFAULT_CANVAS_SIZE,
        zoom: DEFAULT_ZOOM,
        bench: None,
        noise: false,
    };
    while let Some(arg) = args.next() {
        match arg.as_str() {
            "--canvas" => {
                options.canvas_size = parse_number(args.next(), "--canvas", 1..=MAX_IMAGE_SIDE)?
            }
            "--zoom" => options.zoom = parse_number(args.next(), "--zoom", 1..=64)?,
            "--bench" => options.bench = Some(BenchPlan::new(BENCH_PHASE)),
            "--noise" => options.noise = true,
            other => return Err(format!("unknown argument: {other}")),
        }
    }
    Ok(options)
}

fn parse_number(
    value: Option<String>,
    flag: &str,
    range: std::ops::RangeInclusive<u32>,
) -> Result<u32, String> {
    let value = value.ok_or_else(|| format!("{flag} needs a value"))?;
    value
        .parse::<u32>()
        .ok()
        .filter(|number| range.contains(number))
        .ok_or_else(|| {
            format!(
                "{flag} must be a number in {}..={}",
                range.start(),
                range.end()
            )
        })
}
