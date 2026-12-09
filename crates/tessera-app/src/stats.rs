//! 캔버스 그리기 성능 측정. CPU에서 장면을 만드는 시간과 프레임 간격만 잰다(GPU 시간은 아님).

use std::collections::VecDeque;
use std::time::{Duration, Instant};

/// 평균을 낼 최근 프레임 수.
const WINDOW: usize = 120;
/// 이보다 긴 간격은 멈춰 있던 시간으로 보고 프레임 간격 통계에서 뺀다.
const IDLE_GAP: Duration = Duration::from_millis(250);

#[derive(Default)]
pub struct FrameStats {
    last_paint: Option<Instant>,
    intervals_ms: VecDeque<f32>,
    paint_ms: VecDeque<f32>,
    work_items: VecDeque<u32>,
}

#[derive(Clone, Copy, Debug, Default)]
pub struct StatsSummary {
    pub fps: f32,
    pub worst_interval_ms: f32,
    pub avg_paint_ms: f32,
    pub worst_paint_ms: f32,
    pub avg_work_items: f32,
}

impl FrameStats {
    pub fn record(&mut self, started: Instant, work_items: u32) {
        let now = Instant::now();
        if let Some(last) = self.last_paint {
            let interval = started - last;
            if interval < IDLE_GAP {
                push_bounded(&mut self.intervals_ms, interval.as_secs_f32() * 1000.0);
            }
        }
        self.last_paint = Some(started);
        push_bounded(&mut self.paint_ms, (now - started).as_secs_f32() * 1000.0);
        push_bounded(&mut self.work_items, work_items);
    }

    pub fn summary(&self) -> StatsSummary {
        let avg = |values: &VecDeque<f32>| {
            if values.is_empty() {
                0.0
            } else {
                values.iter().sum::<f32>() / values.len() as f32
            }
        };
        let max = |values: &VecDeque<f32>| values.iter().copied().fold(0.0, f32::max);
        let avg_interval = avg(&self.intervals_ms);
        StatsSummary {
            fps: if avg_interval > 0.0 {
                1000.0 / avg_interval
            } else {
                0.0
            },
            worst_interval_ms: max(&self.intervals_ms),
            avg_paint_ms: avg(&self.paint_ms),
            worst_paint_ms: max(&self.paint_ms),
            avg_work_items: if self.work_items.is_empty() {
                0.0
            } else {
                self.work_items.iter().sum::<u32>() as f32 / self.work_items.len() as f32
            },
        }
    }

    pub fn reset(&mut self) {
        *self = Self::default();
    }
}

fn push_bounded<T>(values: &mut VecDeque<T>, value: T) {
    if values.len() == WINDOW {
        values.pop_front();
    }
    values.push_back(value);
}
