import { SYSTEMS } from './systems';

// Независимый CPU-анализатор: полный спектр Ляпунова методом Бенеттина
// с ортогонализацией Грама-Шмидта и размерность Каплана-Йорке.
// Сечение Пуанкаре и бифуркационную диаграмму убрали по требованию.

// ArrayLike<number> принимает и number[], и Float64Array — это и лечит ts(2345).
function field(s: number, P: ArrayLike<number>, x: number, y: number, z: number, out: Float64Array) {
  const a = P[0], b = P[1], c = P[2], d = P[3], e = P[4], f = P[5];
  switch (s) {
    case 0: out[0] = a * (y - x); out[1] = x * (b - z) - y; out[2] = x * y - c * z; break;
    case 1: out[0] = Math.sin(y) - a * x; out[1] = Math.sin(z) - a * y; out[2] = Math.sin(x) - a * z; break;
    case 2: out[0] = (z - b) * x - d * y; out[1] = d * x + (z - b) * y;
      out[2] = c + a * z - z * z * z / 3 - (x * x + y * y) * (1 + e * z) + f * z * x * x * x; break;
    case 3: out[0] = -a * x - 4 * y - 4 * z - y * y; out[1] = -a * y - 4 * z - 4 * x - z * z; out[2] = -a * z - 4 * x - 4 * y - x * x; break;
    case 4: out[0] = y - a * x + b * y * z; out[1] = c * y - x * z + z; out[2] = d * x * y - e * z; break;
    case 5: out[0] = a * x - y * z; out[1] = b * y + x * z; out[2] = c * z + x * y / 3; break;
    case 6: out[0] = -y - z; out[1] = x + a * y; out[2] = b + z * (x - c); break;
    case 7: out[0] = a * (y - x); out[1] = -x * z + c * y; out[2] = x * y - b * z; break;
    case 8: out[0] = -a * (x + y); out[1] = -y - a * x * z; out[2] = a * x * y + b; break;
    case 9: out[0] = y; out[1] = z; out[2] = -a * x - b * y - c * z - x * x * x; break;
    case 10: out[0] = a * (y - x) + d * x * z; out[1] = b * x + f * y - x * z; out[2] = c * z + x * y - e * x * x; break;
    default: out[0] = y; out[1] = -x + y * z; out[2] = a - y * y; break;
  }
}

function rk4(s: number, P: ArrayLike<number>, p: Float64Array, h: number, k: Float64Array[], t: Float64Array) {
  field(s, P, p[0], p[1], p[2], k[0]);
  t[0] = p[0] + 0.5 * h * k[0][0]; t[1] = p[1] + 0.5 * h * k[0][1]; t[2] = p[2] + 0.5 * h * k[0][2];
  field(s, P, t[0], t[1], t[2], k[1]);
  t[0] = p[0] + 0.5 * h * k[1][0]; t[1] = p[1] + 0.5 * h * k[1][1]; t[2] = p[2] + 0.5 * h * k[1][2];
  field(s, P, t[0], t[1], t[2], k[2]);
  t[0] = p[0] + h * k[2][0]; t[1] = p[1] + h * k[2][1]; t[2] = p[2] + h * k[2][2];
  field(s, P, t[0], t[1], t[2], k[3]);
  p[0] += (h / 6) * (k[0][0] + 2 * k[1][0] + 2 * k[2][0] + k[3][0]);
  p[1] += (h / 6) * (k[0][1] + 2 * k[1][1] + 2 * k[2][1] + k[3][1]);
  p[2] += (h / 6) * (k[0][2] + 2 * k[1][2] + 2 * k[2][2] + k[3][2]);
}

export interface AnalysisStats { l1: number; l2: number; l3: number; sum: number; dky: number; }

export interface StepOpts { paused: boolean; dt: number; substeps: number; timeScale: number; }

export class AnalysisEngine {
  private sysIndex = 0;
  private params = new Float64Array(6);

  private base = new Float64Array(3);
  private pert = [new Float64Array(3), new Float64Array(3), new Float64Array(3)];
  private eps = 1e-6;
  private accum = [0, 0, 0];
  private T = 0;
  private k = [new Float64Array(3), new Float64Array(3), new Float64Array(3), new Float64Array(3)];
  private tmp = new Float64Array(3);
  private d = [new Float64Array(3), new Float64Array(3), new Float64Array(3)];
  private e = [new Float64Array(3), new Float64Array(3), new Float64Array(3)];

  private raf = 0;
  private opts: StepOpts = { paused: false, dt: 0.006, substeps: 2, timeScale: 1 };
  private disposed = false;

  constructor(systemId: string) {
    this.setSystem(systemId);
    const loop = () => {
      if (this.disposed) return;
      this.step();
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  setStepOpts(o: StepOpts) { this.opts = o; }

  private nativeHalf() { return 11 / this.scale(); }
  private scale() { return SYSTEMS[this.sysIndex].scale; }

  setSystem(id: string) {
    const i = SYSTEMS.findIndex(s => s.id === id);
    if (i < 0) return;
    this.sysIndex = i;
    const m = SYSTEMS[i];
    this.params.fill(0);
    m.params.forEach((p, j) => { this.params[j] = p.def; });
    this.eps = 1e-7 * Math.max(1, this.nativeHalf());
    this.resetSpectrum();
  }

  setParams(values: number[]) { values.forEach((v, i) => { this.params[i] = v; }); }

  private resetSpectrum() {
    const m = SYSTEMS[this.sysIndex];
    const r = m.seedRadius * 0.3;
    this.base[0] = m.seedCenter[0] + (Math.random() - 0.5) * r;
    this.base[1] = m.seedCenter[1] + (Math.random() - 0.5) * r;
    this.base[2] = m.seedCenter[2] + (Math.random() - 0.5) * r;
    for (let i = 0; i < 3; i++) {
      this.pert[i][0] = this.base[0]; this.pert[i][1] = this.base[1]; this.pert[i][2] = this.base[2];
      this.pert[i][i] += this.eps;
    }
    this.accum = [0, 0, 0]; this.T = 0;
  }

  // Бенеттин: базовая траектория + 3 касательных вектора, ортогонализация каждый кадр.
  private advanceSpectrum(h: number, sub: number) {
    for (let s = 0; s < sub; s++) {
      rk4(this.sysIndex, this.params, this.base, h, this.k, this.tmp);
      for (let i = 0; i < 3; i++) rk4(this.sysIndex, this.params, this.pert[i], h, this.k, this.tmp);
    }
    for (let i = 0; i < 3; i++) {
      this.d[i][0] = this.pert[i][0] - this.base[0];
      this.d[i][1] = this.pert[i][1] - this.base[1];
      this.d[i][2] = this.pert[i][2] - this.base[2];
    }
    const norms = [0, 0, 0];
    for (let i = 0; i < 3; i++) {
      const v = this.d[i];
      for (let j = 0; j < i; j++) {           // Грам-Шмидт: убираем проекции на e_j
        const dot = v[0] * this.e[j][0] + v[1] * this.e[j][1] + v[2] * this.e[j][2];
        v[0] -= dot * this.e[j][0]; v[1] -= dot * this.e[j][1]; v[2] -= dot * this.e[j][2];
      }
      const n = Math.hypot(v[0], v[1], v[2]);
      norms[i] = n;
      if (n > 1e-300 && isFinite(n)) {
        this.e[i][0] = v[0] / n; this.e[i][1] = v[1] / n; this.e[i][2] = v[2] / n;
      } else {
        this.e[i][0] = i === 0 ? 1 : 0; this.e[i][1] = i === 1 ? 1 : 0; this.e[i][2] = i === 2 ? 1 : 0;
      }
      this.pert[i][0] = this.base[0] + this.eps * this.e[i][0];
      this.pert[i][1] = this.base[1] + this.eps * this.e[i][1];
      this.pert[i][2] = this.base[2] + this.eps * this.e[i][2];
    }
    const total = h * sub;
    const decay = Math.exp(-total / 25);      // забывание: спектр подстраивается под новые коэффициенты
    for (let i = 0; i < 3; i++) {
      const n = norms[i];
      if (n > 1e-300 && isFinite(n)) this.accum[i] = this.accum[i] * decay + Math.log(n / this.eps);
    }
    this.T = this.T * decay + total;
    if (!isFinite(this.base[0]) || Math.hypot(this.base[0], this.base[1], this.base[2]) > 1e6) this.resetSpectrum();
  }

  private step() {
    if (this.opts.paused) return;
    const h = this.opts.dt * this.opts.timeScale;
    if (h > 0) this.advanceSpectrum(h, Math.max(1, this.opts.substeps));
  }

  getStats(): AnalysisStats {
    const l = this.T > 1e-9 ? this.accum.map(a => a / this.T) : [0, 0, 0];
    const sorted = [...l].sort((x, y) => y - x);
    const sum = sorted[0] + sorted[1] + sorted[2];
    let dky = 0;
    if (sorted[0] > 0) {
      let acc = 0, j = 0;
      for (let i = 0; i < 3; i++) {
        if (acc + sorted[i] >= 0) { acc += sorted[i]; j = i + 1; } else break;
      }
      if (j >= 3) dky = 3;
      else dky = j + acc / Math.max(1e-9, Math.abs(sorted[j]));
    }
    return { l1: sorted[0], l2: sorted[1], l3: sorted[2], sum, dky };
  }

  dispose() { this.disposed = true; cancelAnimationFrame(this.raf); }
}