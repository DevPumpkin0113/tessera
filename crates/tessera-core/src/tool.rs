use crate::{Document, PixelPos, Rgba};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Tool {
    Pencil,
    Eraser,
}

impl Tool {
    fn paint_color(self, color: Rgba) -> Rgba {
        match self {
            Tool::Pencil => color,
            Tool::Eraser => Rgba::TRANSPARENT,
        }
    }
}

/// 누르고 끌다가 떼기까지의 한 획. 획 하나가 실행 취소 한 단계다.
///
/// 마우스 이벤트는 띄엄띄엄 오므로 직전 위치와 새 위치 사이를 직선으로 이어 칠한다.
/// 끝나면 [`Stroke::finish`]를 불러 기록을 닫는다.
#[derive(Debug)]
#[must_use = "call `finish` to record the stroke for undo"]
pub struct Stroke {
    tool: Tool,
    color: Rgba,
    last: PixelPos,
}

impl Stroke {
    /// 획을 시작하고 첫 픽셀을 칠한다.
    pub fn begin(document: &mut Document, tool: Tool, color: Rgba, pos: PixelPos) -> Self {
        Self::begin_line(document, tool, color, pos, pos)
    }

    /// `from`에서 `to`까지 직선을 칠하며 획을 시작한다. Shift+클릭으로 직전 점과 이을 때 쓴다.
    pub fn begin_line(
        document: &mut Document,
        tool: Tool,
        color: Rgba,
        from: PixelPos,
        to: PixelPos,
    ) -> Self {
        document.begin_edit();
        let paint = tool.paint_color(color);
        for point in line(from, to) {
            document.set_pixel(point, paint);
        }
        Self {
            tool,
            color,
            last: to,
        }
    }

    /// 직전 위치에서 `pos`까지 칠한다.
    pub fn move_to(&mut self, document: &mut Document, pos: PixelPos) {
        if pos == self.last {
            return;
        }
        let color = self.tool.paint_color(self.color);
        // 시작점은 앞 호출에서 이미 칠했으므로 건너뛴다.
        for point in line(self.last, pos).skip(1) {
            document.set_pixel(point, color);
        }
        self.last = pos;
    }

    /// 마지막으로 칠한 위치. 다음 Shift+클릭 직선의 시작점이 된다.
    pub fn last(&self) -> PixelPos {
        self.last
    }

    /// 획을 끝내고 실행 취소 기록에 남긴다. 바뀐 픽셀이 있었으면 `true`.
    pub fn finish(self, document: &mut Document) -> bool {
        document.end_edit()
    }
}

/// 두 점을 잇는 브레젠험 직선. 양 끝점을 포함한다.
fn line(from: PixelPos, to: PixelPos) -> impl Iterator<Item = PixelPos> {
    let dx = (to.x - from.x).abs();
    let dy = -(to.y - from.y).abs();
    let step_x = if from.x < to.x { 1 } else { -1 };
    let step_y = if from.y < to.y { 1 } else { -1 };
    let mut error = dx + dy;
    let mut current = from;
    let mut done = false;

    std::iter::from_fn(move || {
        if done {
            return None;
        }
        let point = current;
        if current == to {
            done = true;
        } else {
            let doubled = 2 * error;
            if doubled >= dy {
                error += dy;
                current.x += step_x;
            }
            if doubled <= dx {
                error += dx;
                current.y += step_y;
            }
        }
        Some(point)
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn line_includes_both_ends_without_gaps() {
        let points: Vec<_> = line(PixelPos::new(0, 0), PixelPos::new(5, 2)).collect();
        assert_eq!(points.first(), Some(&PixelPos::new(0, 0)));
        assert_eq!(points.last(), Some(&PixelPos::new(5, 2)));
        assert_eq!(points.len(), 6);
        for pair in points.windows(2) {
            assert!((pair[1].x - pair[0].x).abs() <= 1 && (pair[1].y - pair[0].y).abs() <= 1);
        }
    }

    #[test]
    fn single_point_line() {
        let points: Vec<_> = line(PixelPos::new(3, 3), PixelPos::new(3, 3)).collect();
        assert_eq!(points, vec![PixelPos::new(3, 3)]);
    }

    #[test]
    fn stroke_fills_gaps_between_events() {
        let mut document = Document::new(8, 8);
        let mut stroke = Stroke::begin(
            &mut document,
            Tool::Pencil,
            Rgba::BLACK,
            PixelPos::new(0, 0),
        );
        stroke.move_to(&mut document, PixelPos::new(7, 0));
        stroke.finish(&mut document);
        assert!((0..8).all(|x| document.image().get(PixelPos::new(x, 0)) == Some(Rgba::BLACK)));
    }

    #[test]
    fn eraser_clears_pixels() {
        let mut document = Document::new(4, 4);
        document.set_pixel(PixelPos::new(1, 1), Rgba::BLACK);
        Stroke::begin(
            &mut document,
            Tool::Eraser,
            Rgba::BLACK,
            PixelPos::new(1, 1),
        )
        .finish(&mut document);
        assert_eq!(
            document.image().get(PixelPos::new(1, 1)),
            Some(Rgba::TRANSPARENT)
        );
    }

    #[test]
    fn stroke_outside_canvas_is_clipped() {
        let mut document = Document::new(4, 4);
        let mut stroke = Stroke::begin(
            &mut document,
            Tool::Pencil,
            Rgba::BLACK,
            PixelPos::new(-3, 1),
        );
        stroke.move_to(&mut document, PixelPos::new(6, 1));
        stroke.finish(&mut document);
        assert!((0..4).all(|x| document.image().get(PixelPos::new(x, 1)) == Some(Rgba::BLACK)));
    }

    #[test]
    fn whole_stroke_is_one_undo_step() {
        let mut document = Document::new(8, 8);
        let mut stroke = Stroke::begin(
            &mut document,
            Tool::Pencil,
            Rgba::BLACK,
            PixelPos::new(0, 0),
        );
        stroke.move_to(&mut document, PixelPos::new(3, 0));
        stroke.move_to(&mut document, PixelPos::new(3, 3));
        assert!(stroke.finish(&mut document));

        assert!(document.undo());
        assert!(document.image().to_rgba8().iter().all(|&byte| byte == 0));
        assert!(!document.can_undo());
    }

    #[test]
    fn line_stroke_connects_from_previous_point() {
        let mut document = Document::new(8, 8);
        let stroke = Stroke::begin_line(
            &mut document,
            Tool::Pencil,
            Rgba::BLACK,
            PixelPos::new(0, 2),
            PixelPos::new(5, 2),
        );
        assert_eq!(stroke.last(), PixelPos::new(5, 2));
        stroke.finish(&mut document);
        assert!((0..=5).all(|x| document.image().get(PixelPos::new(x, 2)) == Some(Rgba::BLACK)));
    }
}
