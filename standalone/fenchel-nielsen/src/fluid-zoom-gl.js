// fluid-zoom-gl.js — Camera-tracked nested fine-scale Navier-Stokes child solver for zoomed Euclidean wallpapers.
//
// Modeled directly on `standalone/turbulence-multi-scale/`:
//   - Integer-texel-snapped world window (lossless texelFetch shift on pan; Catmull-Rom parent init on borders)
//   - Half-octave span quantization with hysteresis (sharp ~1 px/texel detail at 2x..32x zoom)
//   - Wallpaper-symmetric pseudoscalar curl-noise cascade (exact zero mirror flux + rotational/reflectional equivariance)
//   - Low-frequency parent velocity & dye anchoring (parent Jets pulses flow into fine child eddies without blurring them)
//   - Lazily compiled & allocated ONLY when zooming into a Euclidean wallpaper (zero cost at 1x or on H/S domains)

const QUAD_VS = `#version 300 es
precision highp float;
precision highp int;
void main() {
  vec2 p = vec2((gl_VertexID & 1) << 2, (gl_VertexID & 2) << 1) - 1.0;
  gl_Position = vec4(p, 0.0, 1.0);
}`;

const SAMPLE_PARENT_GLSL = `
vec4 sampleParentDyeCrisp(sampler2D tex, vec2 uv, float res) {
  vec2 samplePos = uv * res;
  vec2 texPos1 = floor(samplePos - 0.5) + 0.5;
  vec2 f = samplePos - texPos1;
  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f));
  vec2 w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
  vec2 w2 = f * (0.5 + f * (2.0 - 1.5 * f));
  vec2 w3 = f * f * (-0.5 + 0.5 * f);
  vec2 w12 = w1 + w2;
  vec2 offset12 = w2 / max(vec2(1e-5), w12);
  vec2 tc0 = (texPos1 - 1.0) / res;
  vec2 tc3 = (texPos1 + 2.0) / res;
  vec2 tc12 = (texPos1 + offset12) / res;
  float s0 = w0.x * w12.y;
  float s1 = w12.x * w0.y;
  float s2 = w12.x * w12.y;
  float s3 = w12.x * w3.y;
  float s4 = w3.x * w12.y;
  vec4 t0 = textureLod(tex, vec2(tc0.x, tc12.y), 0.0);
  vec4 t1 = textureLod(tex, vec2(tc12.x, tc0.y), 0.0);
  vec4 t2 = textureLod(tex, tc12, 0.0);
  vec4 t3 = textureLod(tex, vec2(tc12.x, tc3.y), 0.0);
  vec4 t4 = textureLod(tex, vec2(tc3.x, tc12.y), 0.0);
  vec4 c = (s0 * t0 + s1 * t1 + s2 * t2 + s3 * t3 + s4 * t4) / max(1e-5, s0 + s1 + s2 + s3 + s4);
  vec4 nbMin = min(t2, min(min(t0, t4), min(t1, t3)));
  vec4 nbMax = max(t2, max(max(t0, t4), max(t1, t3)));
  vec4 nbAvg = 0.25 * (t0 + t1 + t3 + t4);
  c = clamp(c + 0.45 * (t2 - nbAvg), nbMin, nbMax);
  return clamp(c, vec4(0.0), vec4(1.0));
}
vec2 worldToParentUv(vec2 xm, vec4 invM) {
  return fract(vec2(invM.x * xm.x + invM.y * xm.y, invM.z * xm.x + invM.w * xm.y));
}
`;

// Smooth world-locked wallpaper-symmetric 2D curl-noise cascade.
// Evaluates a 3-octave pseudoscalar streamfunction psi(fold_G(xm), t) * det(g) * seamFade
// and takes its exact finite-difference curl (dpsi/dy, -dpsi/dx) in orthonormal world space:
// identically divergence-free, zero flux across every wallpaper mirror, and 100% G-equivariant!
const ZOOM_SYM_CURL_GLSL = `
vec2 zHash2(vec2 p) {
  vec2 q = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
  return fract(sin(q) * 43758.5453123) * 2.0 - 1.0;
}
float zGradNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = dot(zHash2(i + vec2(0.0, 0.0)), f - vec2(0.0, 0.0));
  float b = dot(zHash2(i + vec2(1.0, 0.0)), f - vec2(1.0, 0.0));
  float c = dot(zHash2(i + vec2(0.0, 1.0)), f - vec2(0.0, 1.0));
  float d = dot(zHash2(i + vec2(1.0, 1.0)), f - vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
float zStreamRaw(vec2 q, float t) {
  vec2 p1 = q + vec2(0.14 * t, -0.09 * t);
  vec2 p2 = q * 2.03 + vec2(-0.22 * t, 0.17 * t) + vec2(7.3, -4.1);
  vec2 p3 = q * 4.07 + vec2(0.31 * t, 0.25 * t) + vec2(-11.7, 9.2);
  return zGradNoise(p1) + 0.50 * zGradNoise(p2) + 0.25 * zGradNoise(p3);
}
float zSymPsi(
  vec2 xm, float freq, float t, float seamWidth,
  vec4 invM, vec2 e1, vec2 e2, vec2 domCenter,
  int symCount, vec4 symM[12], vec2 symT[12], vec4 symA[12]
) {
  vec2 uv = fract(vec2(invM.x * xm.x + invM.y * xm.y, invM.z * xm.x + invM.w * xm.y));
  vec2 bestD = vec2(0.0);
  float bestD2 = 1e9;
  float secondD2 = 1e9;
  float bestDet = 1.0;
  for (int k = 0; k < 12; k++) {
    if (k >= symCount) break;
    vec4 M = symM[k];
    vec2 tr = symT[k];
    vec2 uvk = fract(vec2(M.x * uv.x + M.y * uv.y + tr.x, M.z * uv.x + M.w * uv.y + tr.y));
    vec2 duv = uvk - domCenter;
    duv -= floor(duv + 0.5);
    vec2 dc = duv.x * e1 + duv.y * e2;
    float d2 = dot(dc, dc);
    if (d2 < bestD2) {
      secondD2 = bestD2;
      bestD2 = d2;
      bestD = dc;
      vec4 A = symA[k];
      bestDet = (A.x * A.w - A.y * A.z) >= 0.0 ? 1.0 : -1.0;
    } else if (d2 < secondD2) {
      secondD2 = d2;
    }
  }
  float wallGap = symCount > 1 ? max(0.0, sqrt(secondD2) - sqrt(bestD2)) : 1.0;
  float seamFade = symCount > 1 ? smoothstep(0.0, max(1e-4, seamWidth), wallGap) : 1.0;
  return bestDet * seamFade * zStreamRaw(bestD * freq, t);
}
vec2 zSymCurlNoise(
  vec2 xm, float freq, float t, float eps, float seamWidth,
  vec4 invM, vec2 e1, vec2 e2, vec2 domCenter,
  int symCount, vec4 symM[12], vec2 symT[12], vec4 symA[12]
) {
  float pL = zSymPsi(xm - vec2(eps, 0.0), freq, t, seamWidth, invM, e1, e2, domCenter, symCount, symM, symT, symA);
  float pR = zSymPsi(xm + vec2(eps, 0.0), freq, t, seamWidth, invM, e1, e2, domCenter, symCount, symM, symT, symA);
  float pB = zSymPsi(xm - vec2(0.0, eps), freq, t, seamWidth, invM, e1, e2, domCenter, symCount, symM, symT, symA);
  float pT = zSymPsi(xm + vec2(0.0, eps), freq, t, seamWidth, invM, e1, e2, domCenter, symCount, symM, symT, symA);
  return vec2(pT - pB, -(pR - pL)) / max(1e-5, 2.0 * eps * freq);
}
`;

const ZOOM_SHIFT_INIT_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uSelf;
uniform sampler2D uParent;
uniform ivec2 uSize;
uniform ivec2 uShiftTexels;
uniform int uForceInit;
uniform int uIsVel;
uniform float uParentRes;
uniform vec2 uOrigin;
uniform float uSpan;
uniform vec4 uInv;
uniform vec2 uE1;
uniform vec2 uE2;
uniform vec2 uDomCenter;
uniform int uSymCount;
uniform vec4 uSymM[12];
uniform vec2 uSymT[12];
uniform vec4 uSymA[12];
uniform float uTime;
out vec4 o;
` + SAMPLE_PARENT_GLSL + ZOOM_SYM_CURL_GLSL + `
void main() {
  ivec2 dst = ivec2(gl_FragCoord.xy);
  ivec2 src = dst + uShiftTexels;
  if (uForceInit == 0 && src.x >= 0 && src.x < uSize.x && src.y >= 0 && src.y < uSize.y) {
    o = texelFetch(uSelf, src, 0);
    return;
  }
  vec2 uv = (vec2(dst) + 0.5) / vec2(uSize);
  vec2 xm = uOrigin + uv * uSpan;
  vec2 pUv = worldToParentUv(xm, uInv);
  if (uIsVel != 0) {
    vec2 v = textureLod(uParent, pUv, 0.0).xy;
    float spd = length(v);
    if (spd > 1e-3) {
      float freq = 14.0 / max(1e-4, uSpan);
      float eps = 0.004 * uSpan;
      float seamW = 0.025 * uSpan;
      vec2 cn = zSymCurlNoise(xm, freq, uTime, eps, seamW, uInv, uE1, uE2, uDomCenter, uSymCount, uSymM, uSymT, uSymA);
      v += cn * (0.12 * spd);
    }
    o = vec4(v, 0.0, 1.0);
    return;
  }
  o = sampleParentDyeCrisp(uParent, pUv, uParentRes);
}`;

const ZOOM_CURL_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uVelocity;
uniform vec2 uTexelSize;
out vec4 o;
void main() {
  vec2 uv = gl_FragCoord.xy * uTexelSize;
  float vL = texture(uVelocity, uv - vec2(uTexelSize.x, 0.0)).y;
  float vR = texture(uVelocity, uv + vec2(uTexelSize.x, 0.0)).y;
  float vB = texture(uVelocity, uv - vec2(0.0, uTexelSize.y)).x;
  float vT = texture(uVelocity, uv + vec2(0.0, uTexelSize.y)).x;
  float curl = 0.5 * ((vR - vL) - (vT - vB));
  o = vec4(curl, 0.0, 0.0, 1.0);
}`;

const ZOOM_VORTICITY_CASCADE_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uVelocity;
uniform sampler2D uCurl;
uniform sampler2D uDye;
uniform sampler2D uParentVel;
uniform vec2 uTexelSize;
uniform vec2 uDyeTexelSize;
uniform vec2 uOrigin;
uniform float uSpan;
uniform float uDt;
uniform float uCurlStrength;
uniform float uCascadeAmp;
uniform float uTime;
uniform vec4 uInv;
uniform vec2 uE1;
uniform vec2 uE2;
uniform vec2 uDomCenter;
uniform int uSymCount;
uniform vec4 uSymM[12];
uniform vec2 uSymT[12];
uniform vec4 uSymA[12];
out vec4 o;
` + ZOOM_SYM_CURL_GLSL + `
void main() {
  vec2 uv = gl_FragCoord.xy * uTexelSize;
  vec2 vel = texture(uVelocity, uv).xy;

  // 1. Pavel vorticity confinement on the fine child grid
  float cC = texture(uCurl, uv).x;
  float cL = abs(texture(uCurl, uv - vec2(uTexelSize.x, 0.0)).x);
  float cR = abs(texture(uCurl, uv + vec2(uTexelSize.x, 0.0)).x);
  float cB = abs(texture(uCurl, uv - vec2(0.0, uTexelSize.y)).x);
  float cT = abs(texture(uCurl, uv + vec2(0.0, uTexelSize.y)).x);
  vec2 grad = 0.5 * vec2(cR - cL, cT - cB);
  float gLen = length(grad);
  vec2 nrm = gLen > 1e-5 ? grad / gLen : vec2(0.0);
  vec2 confDelta = vec2(nrm.y, -nrm.x) * (uCurlStrength * cC * uDt);
  float maxStep = max(0.45, length(vel) * 0.30);
  float cLen = length(confDelta);
  if (cLen > maxStep) confDelta *= maxStep / cLen;

  // 2. Shear + dye-gradient-triggered wallpaper-symmetric curl-noise cascade
  vec2 vL = texture(uVelocity, uv - vec2(uTexelSize.x, 0.0)).xy;
  vec2 vR = texture(uVelocity, uv + vec2(uTexelSize.x, 0.0)).xy;
  vec2 vB = texture(uVelocity, uv - vec2(0.0, uTexelSize.y)).xy;
  vec2 vT = texture(uVelocity, uv + vec2(0.0, uTexelSize.y)).xy;
  float shear = 0.5 * (length(vR - vL) + length(vT - vB));

  vec4 dC = texture(uDye, uv);
  vec4 dL = texture(uDye, uv - vec2(uDyeTexelSize.x * 2.0, 0.0));
  vec4 dR = texture(uDye, uv + vec2(uDyeTexelSize.x * 2.0, 0.0));
  vec4 dB = texture(uDye, uv - vec2(0.0, uDyeTexelSize.y * 2.0));
  vec4 dT = texture(uDye, uv + vec2(0.0, uDyeTexelSize.y * 2.0));
  float dyeGrad = 0.5 * (length(dR.rgb - dL.rgb) + length(dT.rgb - dB.rgb) + abs(dR.a - dL.a) + abs(dT.a - dB.a));

  vec2 xm = uOrigin + uv * uSpan;
  vec2 pUv = fract(vec2(uInv.x * xm.x + uInv.y * xm.y, uInv.z * xm.x + uInv.w * xm.y));
  vec2 parentVel = textureLod(uParentVel, pUv, 0.0).xy;
  float flowRef = max(length(vel), length(parentVel));

  float inkMask = smoothstep(0.03, 0.16, dC.a);
  float activity = max(
    smoothstep(0.012, 0.22, shear * 1.4 + dyeGrad * 1.3),
    0.45 * inkMask * smoothstep(0.08, 0.85, flowRef)
  );
  vec2 cascadeDelta = vec2(0.0);
  if (activity > 0.005 && uCascadeAmp > 0.0 && flowRef > 0.04) {
    float freq = 14.0 / max(1e-4, uSpan);
    float eps = 0.004 * uSpan;
    float seamW = 0.025 * uSpan;
    vec2 cn = zSymCurlNoise(xm, freq, uTime, eps, seamW, uInv, uE1, uE2, uDomCenter, uSymCount, uSymM, uSymT, uSymA);
    float amp = uCascadeAmp * clamp(flowRef, 0.35, 3.2);
    cascadeDelta = cn * (activity * amp * uDt);
    float cl = length(cascadeDelta);
    if (cl > maxStep) cascadeDelta *= maxStep / cl;
  }

  vel += confDelta + cascadeDelta;

  // 3. Low-frequency parent velocity anchoring + seamless border relaxation
  vec2 r = 5.0 * uTexelSize;
  vec2 velSmooth = 0.2 * (
    vel +
    texture(uVelocity, clamp(uv + vec2(r.x, 0.0), 0.0, 1.0)).xy +
    texture(uVelocity, clamp(uv - vec2(r.x, 0.0), 0.0, 1.0)).xy +
    texture(uVelocity, clamp(uv + vec2(0.0, r.y), 0.0, 1.0)).xy +
    texture(uVelocity, clamp(uv - vec2(0.0, r.y), 0.0, 1.0)).xy
  );
  vec2 targetLow = mix(velSmooth, parentVel, clamp(3.4 * uDt, 0.0, 0.32));
  vel = targetLow + (vel - velSmooth) * 0.992;

  float edgeDist = min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y));
  float wEdge = 1.0 - smoothstep(0.0, 0.08, edgeDist);
  vel = mix(vel, parentVel, wEdge * 0.65);

  float sp = length(vel);
  if (!(sp >= 0.0)) vel = vec2(0.0);
  else if (sp > 28.0) vel *= 28.0 / sp;
  o = vec4(vel, 0.0, 1.0);
}`;

const ZOOM_DIV_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uVelocity;
uniform vec2 uTexelSize;
out vec4 o;
void main() {
  vec2 uv = gl_FragCoord.xy * uTexelSize;
  float vL = texture(uVelocity, uv - vec2(uTexelSize.x, 0.0)).x;
  float vR = texture(uVelocity, uv + vec2(uTexelSize.x, 0.0)).x;
  float vB = texture(uVelocity, uv - vec2(0.0, uTexelSize.y)).y;
  float vT = texture(uVelocity, uv + vec2(0.0, uTexelSize.y)).y;
  o = vec4(0.5 * ((vR - vL) + (vT - vB)), 0.0, 0.0, 1.0);
}`;

const ZOOM_PRESSURE_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uPressure;
uniform sampler2D uDivergence;
uniform vec2 uTexelSize;
uniform ivec2 uSize;
uniform float uWarmScale;
out vec4 o;
void main() {
  ivec2 px = ivec2(gl_FragCoord.xy);
  if (px.x <= 0 || px.y <= 0 || px.x >= uSize.x - 1 || px.y >= uSize.y - 1) {
    o = vec4(0.0, 0.0, 0.0, 1.0);
    return;
  }
  vec2 uv = gl_FragCoord.xy * uTexelSize;
  float pL = uWarmScale * texture(uPressure, uv - vec2(uTexelSize.x, 0.0)).x;
  float pR = uWarmScale * texture(uPressure, uv + vec2(uTexelSize.x, 0.0)).x;
  float pB = uWarmScale * texture(uPressure, uv - vec2(0.0, uTexelSize.y)).x;
  float pT = uWarmScale * texture(uPressure, uv + vec2(0.0, uTexelSize.y)).x;
  float div = texelFetch(uDivergence, px, 0).x;
  o = vec4(0.25 * (pL + pR + pB + pT - div), 0.0, 0.0, 1.0);
}`;

const ZOOM_GRAD_SUB_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uPressure;
uniform sampler2D uVelocity;
uniform vec2 uTexelSize;
out vec4 o;
void main() {
  vec2 uv = gl_FragCoord.xy * uTexelSize;
  float pL = texture(uPressure, uv - vec2(uTexelSize.x, 0.0)).x;
  float pR = texture(uPressure, uv + vec2(uTexelSize.x, 0.0)).x;
  float pB = texture(uPressure, uv - vec2(0.0, uTexelSize.y)).x;
  float pT = texture(uPressure, uv + vec2(0.0, uTexelSize.y)).x;
  vec2 vel = texture(uVelocity, uv).xy - 0.5 * vec2(pR - pL, pT - pB);
  float sp = length(vel);
  if (!(sp >= 0.0)) vel = vec2(0.0);
  else if (sp > 28.0) vel *= 28.0 / sp;
  o = vec4(vel, 0.0, 1.0);
}`;

const ZOOM_ADVECT_VEL_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uVelocity;
uniform vec2 uTexelSize;
uniform float uDt;
uniform float uInvSpan;
uniform float uDissip;
out vec4 o;
void main() {
  vec2 uv = gl_FragCoord.xy * uTexelSize;
  vec2 v0 = texture(uVelocity, uv).xy;
  vec2 uvMid = clamp(uv - (0.5 * uDt * uInvSpan) * v0, vec2(0.5 * uTexelSize), vec2(1.0) - 0.5 * uTexelSize);
  vec2 vMid = texture(uVelocity, uvMid).xy;
  vec2 uvPrev = clamp(uv - (uDt * uInvSpan) * vMid, vec2(0.5 * uTexelSize), vec2(1.0) - 0.5 * uTexelSize);
  vec2 vel = uDissip * texture(uVelocity, uvPrev).xy;
  float sp = length(vel);
  if (!(sp >= 0.0)) vel = vec2(0.0);
  else if (sp > 28.0) vel *= 28.0 / sp;
  o = vec4(vel, 0.0, 1.0);
}`;

const ZOOM_ADVECT_DYE_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uVelocity;
uniform sampler2D uDye;
uniform sampler2D uParentDye;
uniform vec2 uTexelSize;
uniform float uDt;
uniform float uInvSpan;
uniform float uDissip;
uniform vec2 uOrigin;
uniform float uSpan;
uniform vec4 uInv;
uniform float uParentRes;
uniform int uAnchorParent;
out vec4 o;
` + SAMPLE_PARENT_GLSL + `
void main() {
  vec2 uv = gl_FragCoord.xy * uTexelSize;
  vec2 v0 = texture(uVelocity, uv).xy;
  vec2 uvMid = clamp(uv - (0.5 * uDt * uInvSpan) * v0, vec2(0.5 * uTexelSize), vec2(1.0) - 0.5 * uTexelSize);
  vec2 vMid = texture(uVelocity, uvMid).xy;
  vec2 uvPrev = clamp(uv - (uDt * uInvSpan) * vMid, vec2(0.5 * uTexelSize), vec2(1.0) - 0.5 * uTexelSize);
  vec4 cur = clamp(uDissip * texture(uDye, uvPrev), vec4(0.0), vec4(1.0));
  if (uAnchorParent != 0) {
    vec2 xm = uOrigin + uv * uSpan;
    vec4 parentCol = sampleParentDyeCrisp(uParentDye, worldToParentUv(xm, uInv), uParentRes);
    vec2 r = 6.0 * uTexelSize;
    vec4 dyeSmooth = 0.2 * (
      cur +
      texture(uDye, clamp(uv + vec2(r.x, 0.0), 0.0, 1.0)) +
      texture(uDye, clamp(uv - vec2(r.x, 0.0), 0.0, 1.0)) +
      texture(uDye, clamp(uv + vec2(0.0, r.y), 0.0, 1.0)) +
      texture(uDye, clamp(uv - vec2(0.0, r.y), 0.0, 1.0))
    );
    cur = clamp(cur + (parentCol - dyeSmooth) * clamp(2.6 * uDt, 0.0, 0.22), vec4(0.0), vec4(1.0));
    float edgeDist = min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y));
    float wEdge = 1.0 - smoothstep(0.0, 0.07, edgeDist);
    cur = mix(cur, parentCol, wEdge * 0.55);
  }
  o = cur;
}`;

const ZOOM_MACCORMACK_DYE_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uVelocity;
uniform sampler2D uDye;
uniform sampler2D uDyeHat;
uniform sampler2D uParentDye;
uniform vec2 uTexelSize;
uniform ivec2 uSize;
uniform float uDt;
uniform float uInvSpan;
uniform float uDissip;
uniform vec2 uOrigin;
uniform float uSpan;
uniform vec4 uInv;
uniform float uParentRes;
out vec4 o;
` + SAMPLE_PARENT_GLSL + `
void main() {
  ivec2 ij = ivec2(gl_FragCoord.xy);
  vec2 uv = (vec2(ij) + 0.5) * uTexelSize;
  vec2 v0 = texture(uVelocity, uv).xy;

  vec2 uvMidB = clamp(uv - (0.5 * uDt * uInvSpan) * v0, vec2(0.5 * uTexelSize), vec2(1.0) - 0.5 * uTexelSize);
  vec2 vMidB = texture(uVelocity, uvMidB).xy;
  vec2 uvBack = clamp(uv - (uDt * uInvSpan) * vMidB, vec2(0.5 * uTexelSize), vec2(1.0) - 0.5 * uTexelSize);

  vec2 uvMidF = clamp(uv + (0.5 * uDt * uInvSpan) * v0, vec2(0.5 * uTexelSize), vec2(1.0) - 0.5 * uTexelSize);
  vec2 vMidF = texture(uVelocity, uvMidF).xy;
  vec2 uvFwd = clamp(uv + (uDt * uInvSpan) * vMidF, vec2(0.5 * uTexelSize), vec2(1.0) - 0.5 * uTexelSize);

  vec4 phi0 = texelFetch(uDye, ij, 0);
  vec4 phiHat = texelFetch(uDyeHat, ij, 0);
  vec4 phiRev = texture(uDyeHat, uvFwd);
  vec4 phiCorr = phiHat + 0.5 * (phi0 - phiRev);

  vec2 tc = uvBack * vec2(uSize) - 0.5;
  ivec2 b0 = clamp(ivec2(floor(tc)), ivec2(0), uSize - 2);
  vec4 s00 = texelFetch(uDye, b0, 0);
  vec4 s10 = texelFetch(uDye, b0 + ivec2(1, 0), 0);
  vec4 s01 = texelFetch(uDye, b0 + ivec2(0, 1), 0);
  vec4 s11 = texelFetch(uDye, b0 + ivec2(1, 1), 0);
  vec4 cMin = min(min(s00, s10), min(s01, s11));
  vec4 cMax = max(max(s00, s10), max(s01, s11));
  vec4 cur = clamp(uDissip * clamp(phiCorr, cMin, cMax), vec4(0.0), vec4(1.0));

  // Low-frequency parent dye anchoring: parent Jets pulses & strokes flow in seamlessly while
  // fine child turbulent filaments (cur - dyeSmooth) stay 100% crisp and unblurred!
  vec2 xm = uOrigin + uv * uSpan;
  vec4 parentCol = sampleParentDyeCrisp(uParentDye, worldToParentUv(xm, uInv), uParentRes);
  vec2 r = 6.0 * uTexelSize;
  vec4 dyeSmooth = 0.2 * (
    cur +
    texture(uDyeHat, clamp(uv + vec2(r.x, 0.0), 0.0, 1.0)) +
    texture(uDyeHat, clamp(uv - vec2(r.x, 0.0), 0.0, 1.0)) +
    texture(uDyeHat, clamp(uv + vec2(0.0, r.y), 0.0, 1.0)) +
    texture(uDyeHat, clamp(uv - vec2(0.0, r.y), 0.0, 1.0))
  );
  cur = clamp(cur + (parentCol - dyeSmooth) * clamp(2.6 * uDt, 0.0, 0.22), vec4(0.0), vec4(1.0));
  float edgeDist = min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y));
  float wEdge = 1.0 - smoothstep(0.0, 0.07, edgeDist);
  cur = mix(cur, parentCol, wEdge * 0.55);
  o = cur;
}`;

export const ZOOM_SHADERS = Object.freeze({
  QUAD_VS,
  ZOOM_SHIFT_INIT_FS,
  ZOOM_CURL_FS,
  ZOOM_VORTICITY_CASCADE_FS,
  ZOOM_DIV_FS,
  ZOOM_PRESSURE_FS,
  ZOOM_GRAD_SUB_FS,
  ZOOM_ADVECT_VEL_FS,
  ZOOM_ADVECT_DYE_FS,
  ZOOM_MACCORMACK_DYE_FS,
});

/**
 * Pure half-octave window snap helper (exported for unit tests).
 * Quantizes `wantSpan` cleanly to powers of sqrt(2) with hysteresis and snaps the patch origin
 * to an exact integer multiple of the simulation texel size `span / simRes` so panning shifts
 * the grid by exact integers with zero resampling blur.
 */
export function snapZoomWindow(camX, camY, wantSpan, simRes, curSpan = 0) {
  const safeWant = Math.max(0.04, wantSpan);
  let span = curSpan;
  if (!(span > 0) || safeWant > span * 0.96 || safeWant < span * 0.64) {
    const step = Math.ceil(3 * Math.log2(safeWant));
    span = Math.pow(2, step / 3);
  }
  const simDx = span / simRes;
  const ox = Math.round((camX - 0.5 * span) / simDx) * simDx;
  const oy = Math.round((camY - 0.5 * span) / simDx) * simDx;
  return { originX: ox, originY: oy, span, simDx };
}

/**
 * Create the lazily-allocated nested fine-scale Euclidean wallpaper zoom solver.
 */
export function createFluidZoomGL(gl, { velFmt, dyeFmt, scalarFmt, isPhone = false, perf = null } = {}) {
  const SIM_RES = isPhone ? 128 : 256;
  const DYE_RES = isPhone ? 512 : 1024;
  const DYE_PER_SIM = DYE_RES / SIM_RES; // Exact integer 4
  const PRESSURE_ITERS = isPhone ? 6 : 8;

  const emptyVao = gl.createVertexArray();
  let perfHooks = perf || null;
  const parallelExt = typeof gl.getExtension === 'function' ? gl.getExtension('KHR_parallel_shader_compile') : null;
  const hasParallelCompile = !!(parallelExt && typeof parallelExt.COMPLETION_STATUS_KHR === 'number');

  function makeShader(type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    return s;
  }

  function startBatch(fsList) {
    return fsList.map((fsSrc) => {
      const vs = makeShader(gl.VERTEX_SHADER, QUAD_VS);
      const fs = makeShader(gl.FRAGMENT_SHADER, fsSrc);
      const prog = gl.createProgram();
      gl.attachShader(prog, vs);
      gl.attachShader(prog, fs);
      gl.linkProgram(prog);
      return { prog, vs, fs };
    });
  }

  function createFbo(size, fmt, filterOverride = null) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    const flt = filterOverride ?? fmt.filter;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, flt);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, flt);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, fmt.internal, size, size, 0, fmt.format, fmt.type, null);
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.viewport(0, 0, size, size);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, null);
    return {
      tex,
      fbo,
      size,
      attach(unit) {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, tex);
        return unit;
      },
    };
  }

  function createDoubleFbo(size, fmt) {
    let a = createFbo(size, fmt);
    let b = createFbo(size, fmt);
    return {
      size,
      get read() { return a; },
      get write() { return b; },
      swap() { const t = a; a = b; b = t; },
    };
  }

  let pendingBatch = startBatch([
    ZOOM_SHIFT_INIT_FS,
    ZOOM_CURL_FS,
    ZOOM_VORTICITY_CASCADE_FS,
    ZOOM_DIV_FS,
    ZOOM_PRESSURE_FS,
    ZOOM_GRAD_SUB_FS,
    ZOOM_ADVECT_VEL_FS,
    ZOOM_ADVECT_DYE_FS,
    ZOOM_MACCORMACK_DYE_FS,
  ]);
  let ready = false;
  let failed = false;
  let shiftInitP = null, curlP = null, vorticityP = null, divP = null;
  let pressureP = null, gradSubP = null, advectVelP = null, advectDyeP = null, macCormackDyeP = null;
  let allPrograms = [];
  let vel = null, dye = null, pressure = null, curlFbo = null, divFbo = null, dyeTmpFbo = null;

  function finalizeBatch() {
    if (!pendingBatch) return ready;
    const batch = pendingBatch;
    pendingBatch = null;
    try {
      const compiled = batch.map(({ prog, vs, fs }) => {
        const linked = gl.getProgramParameter(prog, gl.LINK_STATUS);
        if (!linked) {
          const vsLog = !gl.getShaderParameter(vs, gl.COMPILE_STATUS) ? gl.getShaderInfoLog(vs) : '';
          const fsLog = !gl.getShaderParameter(fs, gl.COMPILE_STATUS) ? gl.getShaderInfoLog(fs) : '';
          const pLog = gl.getProgramInfoLog(prog);
          gl.deleteShader(vs);
          gl.deleteShader(fs);
          gl.deleteProgram(prog);
          throw new Error(`fluid-zoom-gl link failed: ${vsLog || fsLog || pLog}`);
        }
        gl.deleteShader(vs);
        gl.deleteShader(fs);
        const u = Object.create(null);
        const n = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS);
        for (let i = 0; i < n; i++) {
          const info = gl.getActiveUniform(prog, i);
          if (!info) continue;
          const base = info.name.replace(/\[0\]$/, '');
          u[base] = gl.getUniformLocation(prog, info.name);
        }
        return { prog, u };
      });
      [
        shiftInitP, curlP, vorticityP, divP, pressureP, gradSubP,
        advectVelP, advectDyeP, macCormackDyeP,
      ] = compiled;
      allPrograms = compiled;
      vel = createDoubleFbo(SIM_RES, velFmt);
      dye = createDoubleFbo(DYE_RES, dyeFmt);
      pressure = createDoubleFbo(SIM_RES, scalarFmt);
      curlFbo = createFbo(SIM_RES, scalarFmt, gl.NEAREST);
      divFbo = createFbo(SIM_RES, scalarFmt, gl.NEAREST);
      dyeTmpFbo = createFbo(DYE_RES, dyeFmt);
      ready = true;
      return true;
    } catch (err) {
      failed = true;
      for (const item of batch) {
        if (item.vs) { try { gl.deleteShader(item.vs); } catch { /* ignore */ } }
        if (item.fs) { try { gl.deleteShader(item.fs); } catch { /* ignore */ } }
        if (item.prog) { try { gl.deleteProgram(item.prog); } catch { /* ignore */ } }
      }
      if (!hasParallelCompile) throw err;
      return false;
    }
  }

  function pollReady() {
    if (ready) return true;
    if (failed || !pendingBatch) return false;
    if (hasParallelCompile) {
      for (let i = 0; i < pendingBatch.length; i++) {
        if (!gl.getProgramParameter(pendingBatch[i].prog, parallelExt.COMPLETION_STATUS_KHR)) {
          return false;
        }
      }
    }
    return finalizeBatch();
  }

  // Without KHR_parallel_shader_compile (e.g. unit tests / drivers without async compile), finalize immediately.
  if (!hasParallelCompile) finalizeBatch();

  let valid = false;
  let active = false;
  let blendWeight = 0;
  let domainKey = null;
  let originX = 0;
  let originY = 0;
  let span = 0;
  let lastFbo = null;

  const symMBuf = new Float32Array(12 * 4);
  const symTBuf = new Float32Array(12 * 2);
  const symABuf = new Float32Array(12 * 4);
  let cachedSymCount = 1;
  let cachedInv = [1, 0, 0, 1];
  let cachedE1 = [1, 0];
  let cachedE2 = [0, 1];
  let cachedDomCenter = [0.5, 0.5];

  function loadDomainSyms(domain) {
    const syms = domain.syms || [{ M: [1, 0, 0, 1], t: [0, 0], A: [1, 0, 0, 1] }];
    cachedSymCount = Math.min(12, Math.max(1, syms.length));
    for (let k = 0; k < 12; k++) {
      const s = k < cachedSymCount ? syms[k] : syms[0];
      symMBuf[k * 4] = s.M[0]; symMBuf[k * 4 + 1] = s.M[1];
      symMBuf[k * 4 + 2] = s.M[2]; symMBuf[k * 4 + 3] = s.M[3];
      symTBuf[k * 2] = s.t[0]; symTBuf[k * 2 + 1] = s.t[1];
      symABuf[k * 4] = s.A[0]; symABuf[k * 4 + 1] = s.A[1];
      symABuf[k * 4 + 2] = s.A[2]; symABuf[k * 4 + 3] = s.A[3];
    }
    cachedInv = domain.inv || [1, 0, 0, 1];
    cachedE1 = domain.e1 || [1, 0];
    cachedE2 = domain.e2 || [0, 1];
    cachedDomCenter = domain.domCenter || [0.5, 0.5];
  }

  function bindSymUniforms(u) {
    gl.uniform4f(u.uInv, cachedInv[0], cachedInv[1], cachedInv[2], cachedInv[3]);
    gl.uniform2f(u.uE1, cachedE1[0], cachedE1[1]);
    gl.uniform2f(u.uE2, cachedE2[0], cachedE2[1]);
    gl.uniform2f(u.uDomCenter, cachedDomCenter[0], cachedDomCenter[1]);
    gl.uniform1i(u.uSymCount, cachedSymCount);
    gl.uniform4fv(u.uSymM, symMBuf);
    gl.uniform2fv(u.uSymT, symTBuf);
    gl.uniform4fv(u.uSymA, symABuf);
  }

  function blit(fbo, size) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.viewport(0, 0, size, size);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    lastFbo = fbo;
    if (perfHooks) perfHooks.addCount('fboPasses', 1);
  }

  function runShiftInit(targetDbl, parentTex, size, shiftX, shiftY, forceInit, isVel, parentRes, simTime) {
    gl.useProgram(shiftInitP.prog);
    gl.uniform1i(shiftInitP.u.uSelf, targetDbl.read.attach(0));
    gl.uniform1i(shiftInitP.u.uParent, parentTex.attach(1));
    gl.uniform2i(shiftInitP.u.uSize, size, size);
    gl.uniform2i(shiftInitP.u.uShiftTexels, shiftX, shiftY);
    gl.uniform1i(shiftInitP.u.uForceInit, forceInit ? 1 : 0);
    gl.uniform1i(shiftInitP.u.uIsVel, isVel ? 1 : 0);
    gl.uniform1f(shiftInitP.u.uParentRes, parentRes);
    gl.uniform2f(shiftInitP.u.uOrigin, originX, originY);
    gl.uniform1f(shiftInitP.u.uSpan, span);
    gl.uniform1f(shiftInitP.u.uTime, simTime);
    bindSymUniforms(shiftInitP.u);
    blit(targetDbl.write.fbo, size);
    targetDbl.swap();
  }

  function clearFbo(fbo, size) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.viewport(0, 0, size, size);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }

  return {
    simRes: SIM_RES,
    dyeRes: DYE_RES,
    isReady: () => ready,
    pollReady,
    isActive: () => ready && active && valid && blendWeight > 0.001,
    blendWeight: () => (ready && active && valid ? blendWeight : 0),
    rect: () => ({ originX, originY, span, invSpan: span > 0 ? 1 / span : 0 }),
    dyeTex: () => (dye ? dye.read : null),
    lastWrittenFbo: () => lastFbo,
    setPerf(p) { perfHooks = p || null; },

    invalidate() {
      valid = false;
      active = false;
      blendWeight = 0;
      span = 0;
      domainKey = null;
      lastFbo = null;
    },

    /**
     * Synchronize the nested child window with the current Euclidean wallpaper camera.
     * Returns whether the child cascade is active and ready to step/composite.
     */
    syncWindow(domain, { camX, camY, wantSpan, zoom, parentVelTex, parentDyeTex, parentDyeRes, simTime = 0 }) {
      if (!domain || domain.kind !== 'E' || domain.frieze || domain.rosette || !(zoom > 1.25)) {
        active = false;
        blendWeight = 0;
        return false;
      }
      if (!pollReady()) {
        active = false;
        blendWeight = 0;
        return false;
      }
      const e1Len = Math.hypot(domain.e1[0], domain.e1[1]);
      const e2Len = Math.hypot(domain.e2[0], domain.e2[1]);
      const parentDyeDx = Math.max(e1Len, e2Len) / Math.max(64, parentDyeRes);
      const snapped = snapZoomWindow(camX, camY, wantSpan, SIM_RES, valid && domainKey === domain.key ? span : 0);
      const childDyeDx = snapped.span / DYE_RES;
      const gain = parentDyeDx / Math.max(1e-7, childDyeDx);
      if (gain < 1.12) {
        active = false;
        blendWeight = 0;
        return false;
      }

      const nextBlend = Math.max(0, Math.min(1, (gain - 1.12) / 0.48));
      const needReinit = !valid || domainKey !== domain.key || Math.abs(snapped.span - span) > 1e-7;
      let shiftSimX = 0;
      let shiftSimY = 0;
      if (!needReinit) {
        shiftSimX = Math.round((snapped.originX - originX) / snapped.simDx);
        shiftSimY = Math.round((snapped.originY - originY) / snapped.simDx);
      }
      const fullShift = needReinit || Math.abs(shiftSimX) >= SIM_RES || Math.abs(shiftSimY) >= SIM_RES;

      if (domainKey !== domain.key) loadDomainSyms(domain);
      domainKey = domain.key;
      originX = snapped.originX;
      originY = snapped.originY;
      span = snapped.span;
      active = true;
      blendWeight = nextBlend;

      if (fullShift || shiftSimX !== 0 || shiftSimY !== 0) {
        gl.disable(gl.SCISSOR_TEST);
        gl.disable(gl.BLEND);
        gl.disable(gl.DEPTH_TEST);
        gl.disable(gl.CULL_FACE);
        gl.bindVertexArray(emptyVao);
        runShiftInit(vel, parentVelTex, SIM_RES, shiftSimX, shiftSimY, fullShift, true, parentDyeRes, simTime);
        runShiftInit(dye, parentDyeTex, DYE_RES, shiftSimX * DYE_PER_SIM, shiftSimY * DYE_PER_SIM, fullShift, false, parentDyeRes, simTime);
        if (fullShift) {
          clearFbo(pressure.read.fbo, SIM_RES);
          clearFbo(pressure.write.fbo, SIM_RES);
        }
      }
      valid = true;
      return true;
    },

    step({
      dt = 1 / 60,
      simTime = 0,
      velFade = 0.985,
      dyeFade = 0.9975,
      curlStrength = 28.0,
      parentVelTex,
      parentDyeTex,
      parentDyeRes = 1024,
      dyeAdvect = 'maccormack',
      pressureIters = undefined,
    }) {
      if (!ready || !active || !valid || !(span > 0)) return false;
      gl.bindVertexArray(emptyVao);
      const iters = Number.isFinite(pressureIters) && pressureIters >= 1
        ? Math.min(PRESSURE_ITERS, Math.round(pressureIters))
        : PRESSURE_ITERS;
      const invSim = 1 / SIM_RES;
      const invDye = 1 / DYE_RES;
      const invSpan = 1 / span;
      const velDissip = Math.pow(velFade, dt * 60.0);
      const dyeDissip = Math.pow(dyeFade, dt * 60.0);

      // 1. Curl on child velocity grid
      gl.useProgram(curlP.prog);
      gl.uniform1i(curlP.u.uVelocity, vel.read.attach(0));
      gl.uniform2f(curlP.u.uTexelSize, invSim, invSim);
      blit(curlFbo.fbo, SIM_RES);

      // 2. Vorticity confinement + wallpaper-symmetric curl-noise cascade + low-freq parent vel anchoring
      const effCurl = curlStrength > 0 ? Math.max(curlStrength * 2.2, 32.0) : 0;
      gl.useProgram(vorticityP.prog);
      gl.uniform1i(vorticityP.u.uVelocity, vel.read.attach(0));
      gl.uniform1i(vorticityP.u.uCurl, curlFbo.attach(1));
      gl.uniform1i(vorticityP.u.uDye, dye.read.attach(2));
      gl.uniform1i(vorticityP.u.uParentVel, parentVelTex.attach(3));
      gl.uniform2f(vorticityP.u.uTexelSize, invSim, invSim);
      gl.uniform2f(vorticityP.u.uDyeTexelSize, invDye, invDye);
      gl.uniform2f(vorticityP.u.uOrigin, originX, originY);
      gl.uniform1f(vorticityP.u.uSpan, span);
      gl.uniform1f(vorticityP.u.uDt, dt);
      gl.uniform1f(vorticityP.u.uCurlStrength, effCurl);
      gl.uniform1f(vorticityP.u.uCascadeAmp, 1.35);
      gl.uniform1f(vorticityP.u.uTime, simTime);
      bindSymUniforms(vorticityP.u);
      blit(vel.write.fbo, SIM_RES);
      vel.swap();

      // 3. Divergence & Dirichlet pressure projection
      gl.useProgram(divP.prog);
      gl.uniform1i(divP.u.uVelocity, vel.read.attach(0));
      gl.uniform2f(divP.u.uTexelSize, invSim, invSim);
      blit(divFbo.fbo, SIM_RES);

      gl.useProgram(pressureP.prog);
      gl.uniform1i(pressureP.u.uDivergence, divFbo.attach(1));
      gl.uniform2f(pressureP.u.uTexelSize, invSim, invSim);
      gl.uniform2i(pressureP.u.uSize, SIM_RES, SIM_RES);
      for (let i = 0; i < iters; i++) {
        gl.uniform1i(pressureP.u.uPressure, pressure.read.attach(0));
        gl.uniform1f(pressureP.u.uWarmScale, i === 0 ? 0.8 : 1.0);
        blit(pressure.write.fbo, SIM_RES);
        pressure.swap();
      }

      gl.useProgram(gradSubP.prog);
      gl.uniform1i(gradSubP.u.uPressure, pressure.read.attach(0));
      gl.uniform1i(gradSubP.u.uVelocity, vel.read.attach(1));
      gl.uniform2f(gradSubP.u.uTexelSize, invSim, invSim);
      blit(vel.write.fbo, SIM_RES);
      vel.swap();

      // 4. RK2 velocity advection
      gl.useProgram(advectVelP.prog);
      gl.uniform1i(advectVelP.u.uVelocity, vel.read.attach(0));
      gl.uniform2f(advectVelP.u.uTexelSize, invSim, invSim);
      gl.uniform1f(advectVelP.u.uDt, dt);
      gl.uniform1f(advectVelP.u.uInvSpan, invSpan);
      gl.uniform1f(advectVelP.u.uDissip, velDissip);
      blit(vel.write.fbo, SIM_RES);
      vel.swap();

      // 5. High-res dye advection (MacCormack + low-frequency parent dye anchoring)
      if (dyeAdvect === 'semilag') {
        gl.useProgram(advectDyeP.prog);
        gl.uniform1i(advectDyeP.u.uVelocity, vel.read.attach(0));
        gl.uniform1i(advectDyeP.u.uDye, dye.read.attach(1));
        gl.uniform1i(advectDyeP.u.uParentDye, parentDyeTex.attach(2));
        gl.uniform2f(advectDyeP.u.uTexelSize, invDye, invDye);
        gl.uniform1f(advectDyeP.u.uDt, dt);
        gl.uniform1f(advectDyeP.u.uInvSpan, invSpan);
        gl.uniform1f(advectDyeP.u.uDissip, dyeDissip);
        gl.uniform2f(advectDyeP.u.uOrigin, originX, originY);
        gl.uniform1f(advectDyeP.u.uSpan, span);
        gl.uniform4f(advectDyeP.u.uInv, cachedInv[0], cachedInv[1], cachedInv[2], cachedInv[3]);
        gl.uniform1f(advectDyeP.u.uParentRes, parentDyeRes);
        gl.uniform1i(advectDyeP.u.uAnchorParent, 1);
        blit(dye.write.fbo, DYE_RES);
        dye.swap();
      } else {
        gl.useProgram(advectDyeP.prog);
        gl.uniform1i(advectDyeP.u.uVelocity, vel.read.attach(0));
        gl.uniform1i(advectDyeP.u.uDye, dye.read.attach(1));
        gl.uniform1i(advectDyeP.u.uParentDye, parentDyeTex.attach(2));
        gl.uniform2f(advectDyeP.u.uTexelSize, invDye, invDye);
        gl.uniform1f(advectDyeP.u.uDt, dt);
        gl.uniform1f(advectDyeP.u.uInvSpan, invSpan);
        gl.uniform1f(advectDyeP.u.uDissip, 1.0);
        gl.uniform2f(advectDyeP.u.uOrigin, originX, originY);
        gl.uniform1f(advectDyeP.u.uSpan, span);
        gl.uniform4f(advectDyeP.u.uInv, cachedInv[0], cachedInv[1], cachedInv[2], cachedInv[3]);
        gl.uniform1f(advectDyeP.u.uParentRes, parentDyeRes);
        gl.uniform1i(advectDyeP.u.uAnchorParent, 0);
        blit(dyeTmpFbo.fbo, DYE_RES);

        gl.useProgram(macCormackDyeP.prog);
        gl.uniform1i(macCormackDyeP.u.uVelocity, vel.read.attach(0));
        gl.uniform1i(macCormackDyeP.u.uDye, dye.read.attach(1));
        gl.uniform1i(macCormackDyeP.u.uDyeHat, dyeTmpFbo.attach(2));
        gl.uniform1i(macCormackDyeP.u.uParentDye, parentDyeTex.attach(3));
        gl.uniform2f(macCormackDyeP.u.uTexelSize, invDye, invDye);
        gl.uniform2i(macCormackDyeP.u.uSize, DYE_RES, DYE_RES);
        gl.uniform1f(macCormackDyeP.u.uDt, dt);
        gl.uniform1f(macCormackDyeP.u.uInvSpan, invSpan);
        gl.uniform1f(macCormackDyeP.u.uDissip, dyeDissip);
        gl.uniform2f(macCormackDyeP.u.uOrigin, originX, originY);
        gl.uniform1f(macCormackDyeP.u.uSpan, span);
        gl.uniform4f(macCormackDyeP.u.uInv, cachedInv[0], cachedInv[1], cachedInv[2], cachedInv[3]);
        gl.uniform1f(macCormackDyeP.u.uParentRes, parentDyeRes);
        blit(dye.write.fbo, DYE_RES);
        dye.swap();
      }
      return true;
    },

    dispose() {
      if (pendingBatch) {
        for (const item of pendingBatch) {
          gl.deleteShader(item.vs);
          gl.deleteShader(item.fs);
          gl.deleteProgram(item.prog);
        }
        pendingBatch = null;
      }
      for (const p of allPrograms) gl.deleteProgram(p.prog);
      allPrograms = [];
      const fbos = [
        vel && vel.read, vel && vel.write,
        dye && dye.read, dye && dye.write,
        pressure && pressure.read, pressure && pressure.write,
        curlFbo, divFbo, dyeTmpFbo,
      ];
      for (const f of fbos) {
        if (!f) continue;
        gl.deleteFramebuffer(f.fbo);
        gl.deleteTexture(f.tex);
      }
      vel = dye = pressure = curlFbo = divFbo = dyeTmpFbo = null;
      if (emptyVao && typeof gl.deleteVertexArray === 'function') gl.deleteVertexArray(emptyVao);
      ready = false;
      valid = false;
      active = false;
      blendWeight = 0;
      lastFbo = null;
    },
  };
}
