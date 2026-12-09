/** 숫자 입력란이 받아들이는 범위. 범위가 없으면 그 쪽은 자르지 않는다. */
export interface NumberLimits {
  min?: number;
  max?: number;
  /** 소수를 반올림한다. 기본은 정수만 받는다. */
  integer?: boolean;
}

/** 입력한 글자를 범위에 맞는 수로 바꾼다. 수가 아니면 `null`. */
export function parseNumberInput(
  text: string,
  limits: NumberLimits,
): number | null {
  if (text.trim() === "") return null;
  const value = Number(text);
  return Number.isFinite(value) ? fitNumber(value, limits) : null;
}

/** 값을 범위 안으로 넣고, 정수 입력이면 반올림한다. */
export function fitNumber(value: number, limits: NumberLimits): number {
  const { min = -Infinity, max = Infinity, integer = true } = limits;
  const rounded = integer ? Math.round(value) : value;
  return Math.min(max, Math.max(min, rounded));
}
