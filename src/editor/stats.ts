/** 캔버스 그리기 성능 측정. 그리기에 쓴 CPU 시간과 프레임 간격만 잰다(GPU 시간은 아님). */

/** 평균을 낼 최근 프레임 수. */
const WINDOW = 120;
/** 이보다 긴 간격은 멈춰 있던 시간으로 보고 프레임 간격 통계에서 뺀다. */
const IDLE_GAP_MS = 250;

export interface StatsSummary {
  fps: number;
  worstIntervalMs: number;
  avgPaintMs: number;
  worstPaintMs: number;
  avgWork: number;
}

export class FrameStats {
  private lastPaint: number | null = null;
  private intervals: number[] = [];
  private paints: number[] = [];
  private work: number[] = [];

  record(started: number, finished: number, work: number): void {
    if (this.lastPaint !== null) {
      const interval = started - this.lastPaint;
      if (interval < IDLE_GAP_MS) {
        pushBounded(this.intervals, interval);
      }
    }
    this.lastPaint = started;
    pushBounded(this.paints, finished - started);
    pushBounded(this.work, work);
  }

  summary(): StatsSummary {
    const avgInterval = average(this.intervals);
    return {
      fps: avgInterval > 0 ? 1000 / avgInterval : 0,
      worstIntervalMs: Math.max(0, ...this.intervals),
      avgPaintMs: average(this.paints),
      worstPaintMs: Math.max(0, ...this.paints),
      avgWork: average(this.work),
    };
  }

  reset(): void {
    this.lastPaint = null;
    this.intervals = [];
    this.paints = [];
    this.work = [];
  }
}

function average(values: number[]): number {
  return values.length === 0
    ? 0
    : values.reduce((sum, v) => sum + v, 0) / values.length;
}

function pushBounded(values: number[], value: number): void {
  if (values.length === WINDOW) {
    values.shift();
  }
  values.push(value);
}
