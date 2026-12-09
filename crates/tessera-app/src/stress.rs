//! 드래그로 그리는 상황을 흉내 내는 자동 획. 매 프레임 한 구간씩 그린다.

use std::time::{Duration, Instant};

use tessera_core::{Document, PixelPos, Rgba, Stroke, Tool};

/// 한 프레임에 곡선 위를 나아가는 양(라디안). 256 캔버스에서 프레임당 약 8픽셀, 빠른 드래그 정도다.
const STEP_PER_FRAME: f32 = 0.02;
/// 색을 바꾸는 간격(프레임). 같은 자리를 덧칠해도 픽셀이 실제로 바뀌게 한다.
const FRAMES_PER_COLOR: u32 = 90;

pub struct StressDriver {
    t: f32,
    frame: u32,
    stroke: Option<Stroke>,
    colors: Vec<Rgba>,
}

impl StressDriver {
    pub fn new(colors: Vec<Rgba>) -> Self {
        Self {
            t: 0.0,
            frame: 0,
            stroke: None,
            colors,
        }
    }

    pub fn step(&mut self, document: &mut Document) {
        let (width, height) = (document.width() as f32, document.height() as f32);
        // 리사주 곡선: 캔버스 전체를 고르게 지나간다.
        let x = width / 2.0 + (width / 2.0 - 1.0) * (3.0 * self.t).sin();
        let y = height / 2.0 + (height / 2.0 - 1.0) * (4.0 * self.t + 0.7).sin();
        let pos = PixelPos::new(x as i32, y as i32);

        if self.frame.is_multiple_of(FRAMES_PER_COLOR) {
            let color = self.colors[(self.frame / FRAMES_PER_COLOR) as usize % self.colors.len()];
            self.finish(document);
            self.stroke = Some(Stroke::begin(document, Tool::Pencil, color, pos));
        } else if let Some(stroke) = &mut self.stroke {
            stroke.move_to(document, pos);
        }
        self.t += STEP_PER_FRAME;
        self.frame += 1;
    }

    /// 진행 중인 획을 끝내 실행 취소 기록에 남긴다. 멈추거나 문서를 바꾸기 전에 부른다.
    pub fn finish(&mut self, document: &mut Document) {
        if let Some(stroke) = self.stroke.take() {
            stroke.finish(document);
        }
    }
}

/// `--bench` 실행 계획. 렌더 방식마다 정해진 시간 동안 자동 획을 그리고 결과를 출력한다.
pub struct BenchPlan {
    pub phase_length: Duration,
    pub phase_started: Option<Instant>,
}

impl BenchPlan {
    pub fn new(phase_length: Duration) -> Self {
        Self {
            phase_length,
            phase_started: None,
        }
    }
}

/// 이웃 픽셀 색이 모두 다른 노이즈로 채운다. quad 합치기가 통하지 않는 최악의 경우를 만든다.
pub fn fill_noise(document: &mut Document, colors: &[Rgba]) {
    let mut state: u32 = 0x9E37_79B9;
    for y in 0..document.height() as i32 {
        for x in 0..document.width() as i32 {
            state ^= state << 13;
            state ^= state >> 17;
            state ^= state << 5;
            document.set_pixel(PixelPos::new(x, y), colors[state as usize % colors.len()]);
        }
    }
}
