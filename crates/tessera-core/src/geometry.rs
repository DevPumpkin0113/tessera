/// 캔버스 픽셀 좌표. 캔버스 밖을 가리킬 수 있어 부호가 있다.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Hash)]
pub struct PixelPos {
    pub x: i32,
    pub y: i32,
}

impl PixelPos {
    pub const fn new(x: i32, y: i32) -> Self {
        Self { x, y }
    }
}

/// 캔버스 픽셀 단위의 사각형. 비어 있지 않은 영역만 표현한다.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub struct PixelRect {
    pub x: u32,
    pub y: u32,
    pub width: u32,
    pub height: u32,
}

impl PixelRect {
    pub const fn new(x: u32, y: u32, width: u32, height: u32) -> Self {
        Self {
            x,
            y,
            width,
            height,
        }
    }

    pub const fn pixel(x: u32, y: u32) -> Self {
        Self::new(x, y, 1, 1)
    }

    pub const fn right(&self) -> u32 {
        self.x + self.width
    }

    pub const fn bottom(&self) -> u32 {
        self.y + self.height
    }

    pub fn union(&self, other: &Self) -> Self {
        let x = self.x.min(other.x);
        let y = self.y.min(other.y);
        Self::new(
            x,
            y,
            self.right().max(other.right()) - x,
            self.bottom().max(other.bottom()) - y,
        )
    }

    pub fn intersects(&self, other: &Self) -> bool {
        self.x < other.right()
            && other.x < self.right()
            && self.y < other.bottom()
            && other.y < self.bottom()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn union_covers_both() {
        let a = PixelRect::new(1, 1, 2, 2);
        let b = PixelRect::new(4, 0, 1, 1);
        assert_eq!(a.union(&b), PixelRect::new(1, 0, 4, 3));
    }

    #[test]
    fn touching_edges_do_not_intersect() {
        let a = PixelRect::new(0, 0, 2, 2);
        assert!(!a.intersects(&PixelRect::new(2, 0, 2, 2)));
        assert!(a.intersects(&PixelRect::new(1, 1, 2, 2)));
    }
}
