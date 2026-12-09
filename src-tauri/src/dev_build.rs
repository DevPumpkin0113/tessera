//! 개발 빌드 표시. 설치 버전과 함께 띄워도 구분되게 작업 표시줄 아이콘을 회색으로 바꾼다.
//! 창 제목의 `(dev)`는 화면 쪽이 붙인다(제목이 파일 이름에 따라 바뀌어서).

use tauri::Manager;
use tauri::image::Image;

pub fn mark_window(app: &tauri::App) {
    let Some(window) = app.get_webview_window("main") else {
        return;
    };
    if let Some(icon) = app.default_window_icon() {
        let gray = grayscale(icon.rgba());
        let _ = window.set_icon(Image::new_owned(gray, icon.width(), icon.height()));
    }
}

/// RGB를 밝기(0.299R + 0.587G + 0.114B)로 바꾸고 알파는 유지한다.
fn grayscale(rgba: &[u8]) -> Vec<u8> {
    let mut out = Vec::with_capacity(rgba.len());
    for &[r, g, b, a] in rgba.as_chunks::<4>().0 {
        let luma =
            (0.299 * f32::from(r) + 0.587 * f32::from(g) + 0.114 * f32::from(b)).round() as u8;
        out.extend_from_slice(&[luma, luma, luma, a]);
    }
    out
}

#[cfg(test)]
mod tests {
    use super::grayscale;

    #[test]
    fn grayscale_uses_luminance_and_keeps_alpha() {
        let pixels = [255, 0, 0, 255, 0, 255, 0, 128, 0, 0, 255, 0];
        assert_eq!(
            grayscale(&pixels),
            vec![76, 76, 76, 255, 150, 150, 150, 128, 29, 29, 29, 0]
        );
    }
}
