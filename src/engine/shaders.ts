// Весь GLSL. Свет зафиксирован оптимумом: пик яркости 0.55,
// god-rays и стрики выключены по умолчанию, highlight мягко поджимает пики.
export const QUAD_VERT = /* glsl */ `
precision highp float;
in vec3 position;
out vec2 vUv;
void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

export const SYSTEM_CHUNK = /* glsl */ `
uniform int uSystem;
uniform float uA, uB, uC, uD, uE, uF;

vec3 field(vec3 p) {
  float x = p.x, y = p.y, z = p.z;
  if (uSystem == 0) return vec3(uA * (y - x), x * (uB - z) - y, x * y - uC * z);
  if (uSystem == 1) return sin(p.yzx) - uA * p;
  if (uSystem == 2) return vec3((z - uB) * x - uD * y, uD * x + (z - uB) * y,
    uC + uA * z - z * z * z / 3.0 - (x * x + y * y) * (1.0 + uE * z) + uF * z * x * x * x);
  if (uSystem == 3) return vec3(-uA * x - 4.0 * y - 4.0 * z - y * y, -uA * y - 4.0 * z - 4.0 * x - z * z,
    -uA * z - 4.0 * x - 4.0 * y - x * x);
  if (uSystem == 4) return vec3(y - uA * x + uB * y * z, uC * y - x * z + z, uD * x * y - uE * z);
  if (uSystem == 5) return vec3(uA * x - y * z, uB * y + x * z, uC * z + x * y / 3.0);
  if (uSystem == 6) return vec3(-y - z, x + uA * y, uB + z * (x - uC));
  if (uSystem == 7) return vec3(uA * (y - x), -x * z + uC * y, x * y - uB * z);
  if (uSystem == 8) return vec3(-uA * (x + y), -y - uA * x * z, uA * x * y + uB);
  if (uSystem == 9) return vec3(y, z, -uA * x - uB * y - uC * z - x * x * x);
  if (uSystem == 10) return vec3(uA * (y - x) + uD * x * z, uB * x + uF * y - x * z, uC * z + x * y - uE * x * x);
  return vec3(y, -x + y * z, uA - y * y);
}`;

// Пик яркости压低 до 0.55 — одиночная частица почти никогда не пробивает порог bloom.
export const COLOR_CHUNK = /* glsl */ `
vec3 blackbody(float t) {
  t = clamp(t, 1000.0, 15000.0);
  float ti = t / 100.0;
  float r, g, b;
  if (ti <= 66.0) r = 1.0; else r = 1.292936186 * pow(ti - 60.0, -0.1332047592);
  if (ti <= 66.0) g = 0.3900815788 * log(ti) - 0.6318414438; else g = 1.129890861 * pow(ti - 60.0, -0.0755148492);
  if (ti >= 66.0) b = 1.0; else if (ti <= 19.0) b = 0.0; else b = 0.5432067891 * log(ti - 10.0) - 1.19625408914;
  return clamp(vec3(r, g, b), 0.0, 1.0);
}
vec3 paletteColor(int pal, float t) {
  t = clamp(t, 0.0, 1.0);
  if (pal == 0) return blackbody(mix(1000.0, 15000.0, pow(t, 1.3)));
  if (pal == 1) { vec3 c1 = vec3(0.015, 0.07, 0.32), c2 = vec3(0.0, 0.56, 1.0), c3 = vec3(0.78, 0.97, 1.0);
    return t < 0.5 ? mix(c1, c2, t * 2.0) : mix(c2, c3, (t - 0.5) * 2.0); }
  if (pal == 2) { vec3 c1 = vec3(0.0, 0.12, 0.10), c2 = vec3(0.0, 0.85, 0.46), c3 = vec3(0.82, 1.0, 0.92);
    return t < 0.5 ? mix(c1, c2, t * 2.0) : mix(c2, c3, (t - 0.5) * 2.0); }
  if (pal == 3) { vec3 c1 = vec3(0.08, 0.0, 0.0), c2 = vec3(0.92, 0.27, 0.0), c3 = vec3(1.0, 0.96, 0.62);
    return t < 0.5 ? mix(c1, c2, t * 2.0) : mix(c2, c3, (t - 0.5) * 2.0); }
  float g = pow(t, 1.2);
  return vec3(g * 0.92, g * 0.97, g * 1.06);
}
vec3 shade(int pal, float speed, float norm) {
  float t = clamp(speed / max(norm, 1e-5), 0.0, 1.0);
  return paletteColor(pal, t) * (0.08 + 0.47 * pow(t, 1.5));
}`;

export const SIM_FRAG = /* glsl */ `
precision highp float;
precision highp int;
in vec2 vUv;
out vec4 outColor;
uniform sampler2D tPos;
uniform float uDt;
uniform int uSubsteps;
uniform float uTime;
uniform vec3 uSeedCenter;
uniform float uSeedRadius;
${SYSTEM_CHUNK}
vec3 rk4(vec3 p, float h) {
  vec3 k1 = field(p);
  vec3 k2 = field(p + 0.5 * h * k1);
  vec3 k3 = field(p + 0.5 * h * k2);
  vec3 k4 = field(p + h * k3);
  return p + (h / 6.0) * (k1 + 2.0 * k2 + 2.0 * k3 + k4);
}
float hash(vec2 s) { return fract(sin(dot(s, vec2(127.1, 311.7))) * 43758.5453123); }
void main() {
  vec4 data = texture(tPos, vUv);
  vec3 p = data.xyz;
  float age = data.w;
  for (int i = 0; i < 4; i++) {
    if (i >= uSubsteps) break;
    p = rk4(p, uDt);
    age += uDt;
  }
  if (any(isnan(p)) || dot(p, p) > 2.5e7) {
    float a1 = hash(vUv + uTime) * 6.2831853;
    float a2 = hash(vUv * 1.7 + uTime + 3.1) * 2.0 - 1.0;
    float s = sqrt(max(0.0, 1.0 - a2 * a2));
    p = uSeedCenter + vec3(s * cos(a1), s * sin(a1), a2) * uSeedRadius * hash(vUv * 2.3 + uTime + 7.7);
    age = 0.0;
  }
  outColor = vec4(p, age);
}`;

export const SEED_FRAG = /* glsl */ `
precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform sampler2D tSeed;
void main() { outColor = texture(tSeed, vUv); }`;

// Энергия нормируется на число частиц и площадь сплата и дополнительно
// ограничена сверху — плотное ядро светится, но не выжигает кадр в белый.
export const POINTS_VERT = /* glsl */ `
precision highp float;
precision highp int;
in vec3 position;
uniform sampler2D tPos;
uniform mat4 modelViewMatrix, projectionMatrix;
uniform vec3 uCenter;
uniform vec2 uResolution;
uniform float uScale, uTime, uSize, uPixelRatio, uSpeedNorm, uGlow, uFocusDist, uCount, uEnergy;
uniform int uPalette;
out vec3 vColor;
out float vAlpha;
${SYSTEM_CHUNK}
${COLOR_CHUNK}
void main() {
  vec3 p = texture(tPos, position.xy).xyz;
  float seed = position.z;
  float speed = length(field(p));
  vec4 mv = modelViewMatrix * vec4((p - uCenter) * uScale, 1.0);
  float depth = max(-mv.z, 0.1);

  float tw = 0.86 + 0.14 * sin(uTime * (1.1 + seed * 2.2) + seed * 61.7);
  float coc = clamp(abs(depth - uFocusDist) / max(uFocusDist, 1.0), 0.0, 1.2);
  float size = uSize * uPixelRatio * (150.0 / depth) * (1.0 + coc * 1.1) * tw;
  float S = clamp(size, 1.0, 7.0);
  gl_PointSize = S;

  float area = uResolution.x * uResolution.y;
  float alpha = clamp(uEnergy * area / max(uCount * S * S, 1.0), 0.0, 0.045);
  float fog = exp(-max(depth - uFocusDist * 4.0, 0.0) / max(uFocusDist * 8.0, 1.0));
  float nearFade = smoothstep(0.5, 3.0, depth);

  vColor = shade(uPalette, speed, uSpeedNorm) * uGlow;
  vAlpha = tw * fog * nearFade * alpha / (1.0 + coc * 1.8);
  gl_Position = projectionMatrix * mv;
}`;

export const POINTS_FRAG = /* glsl */ `
precision highp float;
in vec3 vColor;
in float vAlpha;
out vec4 outColor;
void main() {
  vec2 q = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(q, q);
  if (r2 > 1.0) discard;
  float g = exp(-4.5 * r2) - 0.0111;
  outColor = vec4(vColor, g * vAlpha);
}`;
export const HIST_FILL_FRAG = /* glsl */ `
precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform sampler2D tSeed;
uniform float uSimSize, uTrailCount;
${SYSTEM_CHUNK}
void main() {
  float trail = floor(vUv.y * uTrailCount);
  vec2 suv = (vec2(mod(trail, uSimSize), floor(trail / uSimSize)) + 0.5) / uSimSize;
  vec3 p = texture(tSeed, suv).xyz;
  outColor = vec4(p, length(field(p)));
}`;

export const HIST_COLUMN_FRAG = /* glsl */ `
precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform sampler2D tPos;
uniform float uSimSize, uTrailCount;
${SYSTEM_CHUNK}
void main() {
  float trail = floor(vUv.y * uTrailCount);
  vec2 suv = (vec2(mod(trail, uSimSize), floor(trail / uSimSize)) + 0.5) / uSimSize;
  vec3 p = texture(tPos, suv).xyz;
  outColor = vec4(p, length(field(p)));
}`;

export const TRAILS_VERT = /* glsl */ `
precision highp float;
precision highp int;
in vec3 position;
uniform sampler2D tHist;
uniform mat4 modelViewMatrix, projectionMatrix;
uniform vec3 uCenter;
uniform vec2 uResolution;
uniform float uHead, uHistLen, uTrailCount, uScale, uWidth, uPixelRatio, uSpeedNorm, uGlow;
uniform int uPalette;
out vec3 vColor;
out float vAlpha;
out float vSide;
${COLOR_CHUNK}
vec2 histUV(float k, float trail) {
  float idx = mod(uHead - k + uHistLen, uHistLen);
  return vec2((idx + 0.5) / uHistLen, (trail + 0.5) / uTrailCount);
}
void main() {
  float trail = position.x, k = position.y, side = position.z;
  vec4 h0 = texture(tHist, histUV(k, trail));
  vec4 h1;
  float flip = 1.0;
  if (k >= uHistLen - 1.0) { h1 = texture(tHist, histUV(k - 1.0, trail)); flip = -1.0; }
  else { h1 = texture(tHist, histUV(k + 1.0, trail)); }
  vec4 c0 = projectionMatrix * modelViewMatrix * vec4((h0.xyz - uCenter) * uScale, 1.0);
  vec4 c1 = projectionMatrix * modelViewMatrix * vec4((h1.xyz - uCenter) * uScale, 1.0);
  if (c0.w <= 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vColor = vec3(0.0); vAlpha = 0.0; vSide = side; return; }
  vec2 s0 = c0.xy / c0.w * uResolution * 0.5;
  vec2 s1 = c1.w > 0.0 ? c1.xy / c1.w * uResolution * 0.5 : s0 + vec2(1.0, 0.0);
  vec2 d = (s1 - s0) * flip;
  float dl = length(d);
  vec2 dir = dl > 1e-4 ? d / dl : vec2(1.0, 0.0);
  vec2 perp = vec2(-dir.y, dir.x);
  float t = k / (uHistLen - 1.0);
  float taper = pow(1.0 - t, 1.7);
  float wpx = uWidth * 0.5 * taper * uPixelRatio;
  c0.xy += perp * side * wpx * 2.0 / uResolution * c0.w;
  vColor = shade(uPalette, h0.w, uSpeedNorm) * uGlow * 1.2;
  vAlpha = pow(taper, 1.4) * 0.35;
  vSide = side;
  gl_Position = c0;
}`;

export const TRAILS_FRAG = /* glsl */ `
precision highp float;
in vec3 vColor;
in float vAlpha;
in float vSide;
out vec4 outColor;
void main() {
  float e = 1.0 - vSide * vSide;
  outColor = vec4(vColor, vAlpha * e * e);
}`;

export const PASS_VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

export const ACCUM_FRAG = /* glsl */ `
uniform sampler2D tNew, tOld;
uniform float uDamp;
varying vec2 vUv;
void main() { gl_FragColor = mix(texture2D(tNew, vUv), texture2D(tOld, vUv), uDamp); }`;

export const COPY_FRAG = /* glsl */ `
uniform sampler2D tDiffuse;
varying vec2 vUv;
void main() { gl_FragColor = texture2D(tDiffuse, vUv); }`;

// God-rays и стрики выключены (uRays = uStreak = 0). Оставлен только
// мягкий спад яркостей выше 1.0 — ядра остаются цветными, а не выгорают.
export const LENS_FRAG = /* glsl */ `
uniform sampler2D tDiffuse;
uniform float uRays, uStreak;
varying vec2 vUv;
float lum(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
void main() {
  vec3 base = texture2D(tDiffuse, vUv).rgb;
  vec2 dir = vUv - 0.5;
  vec3 rays = vec3(0.0);
  for (int i = 1; i <= 16; i++) {
    float f = float(i) / 16.0;
    vec3 s = texture2D(tDiffuse, vUv - dir * f * 0.35).rgb;
    rays += s * max(lum(s) - 1.0, 0.0) * (1.0 - f);
  }
  rays /= 16.0;
  vec3 streak = vec3(0.0);
  for (int i = -12; i <= 12; i++) {
    float f = float(i) / 12.0;
    vec3 s = texture2D(tDiffuse, vUv + vec2(f * 0.06, 0.0)).rgb;
    streak += s * max(lum(s) - 1.1, 0.0) * (1.0 - abs(f));
  }
  streak /= 25.0;
  vec3 col = base + rays * uRays * 0.8 + streak * uStreak * vec3(0.55, 0.75, 1.0) * 0.9;
  gl_FragColor = vec4(col, 1.0);
}`;

export const FILMIC_FRAG = /* glsl */ `
uniform sampler2D tDiffuse;
uniform float uExposure, uTime, uAberration, uVignette, uGrain, uHighlight;
uniform vec2 uResolution;
varying vec2 vUv;
const mat3 ACES_IN = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777);
const mat3 ACES_OUT = mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602);
vec3 rrtOdt(vec3 v) {
  vec3 a = v * (v + 0.0245786) - 0.000090537;
  vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081;
  return a / b;
}
float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash12(i), b = hash12(i + vec2(1.0, 0.0)), c = hash12(i + vec2(0.0, 1.0)), d = hash12(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 3; i++) { v += a * vnoise(p); p *= 2.1; a *= 0.5; }
  return v;
}
void main() {
  vec2 uv = vUv;
  vec2 c = uv - 0.5;
  float r2 = dot(c, c);
  vec2 off = c * uAberration * (1.0 + 3.0 * r2);
  vec3 col;
  col.r = texture2D(tDiffuse, uv + off).r;
  col.g = texture2D(tDiffuse, uv).g;
  col.b = texture2D(tDiffuse, uv - off).b;

  float voidMask = 1.0 - smoothstep(0.0, 0.015, dot(col, vec3(0.333)));
  float d0 = length(c) * 1.4142;
  float neb = fbm(uv * 3.0 + vec2(uTime * 0.008, uTime * 0.005));
  vec3 nebCol = mix(vec3(0.008, 0.013, 0.028), vec3(0.024, 0.010, 0.040), neb);
  col += voidMask * nebCol * (0.5 + 0.8 * neb) * (1.0 - 0.5 * d0);

  float L = max(col.r, max(col.g, col.b));
  if (L > 1.0) col *= 1.0 / (1.0 + uHighlight * (L - 1.0));

  col *= uExposure;
  col = ACES_OUT * rrtOdt(ACES_IN * col);
  col = clamp(col, 0.0, 1.0);
  float d = length(c) * 1.4142;
  col *= 1.0 - uVignette * smoothstep(0.45, 1.05, d);
  float luma = dot(col, vec3(0.299, 0.587, 0.114));
  float n = hash12(uv * uResolution + vec2(uTime * 60.0, uTime * 83.0));
  col += (n - 0.5) * uGrain * smoothstep(0.02, 0.35, luma);
  gl_FragColor = vec4(pow(max(col, 0.0), vec3(1.0 / 2.2)), 1.0);
}`;