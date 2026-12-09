/// 보정하지 않은(straight) 알파를 가진 8비트 RGBA 색.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Hash)]
pub struct Rgba {
    pub r: u8,
    pub g: u8,
    pub b: u8,
    pub a: u8,
}

impl Rgba {
    pub const TRANSPARENT: Self = Self::new(0, 0, 0, 0);
    pub const BLACK: Self = Self::new(0, 0, 0, 255);
    pub const WHITE: Self = Self::new(255, 255, 255, 255);

    pub const fn new(r: u8, g: u8, b: u8, a: u8) -> Self {
        Self { r, g, b, a }
    }

    /// `0xRRGGBB` 값으로 불투명한 색을 만든다.
    pub const fn from_rgb_hex(hex: u32) -> Self {
        Self::new((hex >> 16) as u8, (hex >> 8) as u8, hex as u8, 255)
    }

    pub const fn to_rgb_hex(self) -> u32 {
        ((self.r as u32) << 16) | ((self.g as u32) << 8) | self.b as u32
    }

    /// 이 색을 불투명한 배경 위에 합성한 결과.
    pub fn over_opaque(self, background: Self) -> Self {
        let alpha = self.a as u32;
        let blend =
            |fg: u8, bg: u8| ((fg as u32 * alpha + bg as u32 * (255 - alpha) + 127) / 255) as u8;
        Self::new(
            blend(self.r, background.r),
            blend(self.g, background.g),
            blend(self.b, background.b),
            255,
        )
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn hex_round_trip() {
        let color = Rgba::from_rgb_hex(0x12_34_56);
        assert_eq!(color, Rgba::new(0x12, 0x34, 0x56, 255));
        assert_eq!(color.to_rgb_hex(), 0x12_34_56);
    }

    #[test]
    fn over_opaque_respects_alpha() {
        let background = Rgba::WHITE;
        assert_eq!(Rgba::TRANSPARENT.over_opaque(background), background);
        assert_eq!(Rgba::BLACK.over_opaque(background), Rgba::BLACK);
        let half = Rgba::new(0, 0, 0, 128).over_opaque(background);
        assert_eq!(half.r, 127);
    }
}
