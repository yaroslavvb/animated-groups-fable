// fluid-zoom-gl.js — Camera-tracked nested fine-scale Navier-Stokes child solver for zoomed Euclidean domains.
//
// Modeled directly on `standalone/turbulence-multi-scale/`:
//   - Integer-texel-snapped world window (lossless texelFetch shift on pan; Catmull-Rom parent or prev-octave init)
//   - Half-octave span quantization with hysteresis (sharp ~1 px/texel detail at 2x..32x zoom)
//   - Smooth temporal blendAlpha ramp (tau = 0.28s) + smoothstep-scaled curl injection (zero pop on entry/exit)
//   - Symmetry-equivariant pseudoscalar curl-noise cascade across wallpapers, friezes, and rosettes
//   - Low-frequency parent velocity & dye anchoring (parent Jets pulses flow into fine child eddies without blurring them)
//   - Lazily compiled & allocated ONLY when active on a Euclidean domain (zero cost at 1x wallpapers or on H/S domains)

import { resolveViscosityTuning, ONE_SCALE } from './fluid-quality.js';

const QUAD_VS = `#version 300 es
precision highp float;
precision highp int;
void main() {
  vec2 p = vec2((gl_VertexID & 1) << 2, (gl_VertexID & 2) << 1) - 1.0;
  gl_Position = vec4(p, 0.0, 1.0);
}`;

const ZOOM_DOMAIN_GLSL = `
vec2 zWorldToRawUv(vec2 xm, vec4 invM, int domainType) {
  vec2 u = vec2(invM.x * xm.x + invM.y * xm.y, invM.z * xm.x + invM.w * xm.y);
  if (domainType == 1) u.y += 0.5;
  return u;
}
float zRosetteFlow(vec2 uv, vec2 ros) {
  float r = length(uv - 0.5);
  return r >= ros.x ? 0.0 : 1.0 - 0.12 * smoothstep(ros.y, ros.x, r);
}
float zRosetteInk(vec2 uv, vec2 ros) {
  float r = length(uv - 0.5);
  if (r >= ros.x) return 0.0;
  float s = clamp((r - ros.y) / max(1e-4, ros.x - ros.y), 0.0, 1.0);
  return 1.0 - 0.035 * s * s;
}
float zFriezeMask(float y) {
  return smoothstep(0.0, 0.05, y) * smoothstep(1.0, 0.95, y);
}
bool zIsInsideDomain(vec2 rawUv, int domainType, vec2 ros) {
  if (domainType == 1) {
    return abs(rawUv.y - 0.5) <= 0.5;
  }
  if (domainType == 2) {
    if (rawUv.x < 0.0 || rawUv.x > 1.0 || rawUv.y < 0.0 || rawUv.y > 1.0) return false;
    if (ros.x > 0.0 && length(rawUv - 0.5) >= ros.x) return false;
    return true;
  }
  return true;
}
vec2 zWrapDomainUv(vec2 rawUv, int domainType) {
  if (domainType == 0) return fract(rawUv);
  if (domainType == 1) return vec2(fract(rawUv.x), clamp(rawUv.y, 0.001, 0.999));
  return clamp(rawUv, vec2(0.001), vec2(0.999));
}
`;

const SAMPLE_PARENT_GLSL = `
vec4 sampleParentDyeCrisp(sampler2D tex, vec2 uv, float res, int domainType, float crisp) {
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
  float eps = 0.5 / max(1.0, res);
  float hi = 1.0 - eps;
  if (domainType == 1) {
    tc0.y = clamp(tc0.y, eps, hi);
    tc12.y = clamp(tc12.y, eps, hi);
    tc3.y = clamp(tc3.y, eps, hi);
  } else if (domainType == 2) {
    tc0 = clamp(tc0, vec2(eps), vec2(hi));
    tc12 = clamp(tc12, vec2(eps), vec2(hi));
    tc3 = clamp(tc3, vec2(eps), vec2(hi));
  }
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
  c = clamp(c + crisp * (t2 - nbAvg), nbMin, nbMax);
  return clamp(c, vec4(0.0), vec4(1.0));
}
`;

// Smooth world-locked symmetry-equivariant 2D curl-noise cascade.
// Evaluates a 3-octave pseudoscalar streamfunction psi(fold_G(xm), t) * det(g) * seamFade
// and takes its exact finite-difference curl (dpsi/dy, -dpsi/dx) in orthonormal world space:
// identically divergence-free, zero flux across every mirror/boundary, and 100% G-equivariant!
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
  int symCount, vec4 symM[12], vec2 symT[12], vec4 symA[12],
  int domainType, vec2 ros
) {
  vec2 rawUv = zWorldToRawUv(xm, invM, domainType);
  if (!zIsInsideDomain(rawUv, domainType, ros)) return 0.0;
  vec2 uv = domainType == 0 ? fract(rawUv) : (domainType == 1 ? vec2(fract(rawUv.x), rawUv.y) : rawUv);
  vec2 bestD = vec2(0.0);
  float bestD2 = 1e9;
  float secondD2 = 1e9;
  float bestDet = 1.0;
  for (int k = 0; k < 12; k++) {
    if (k >= symCount) break;
    vec4 M = symM[k];
    vec2 tr = symT[k];
    vec2 uvk = vec2(M.x * uv.x + M.y * uv.y + tr.x, M.z * uv.x + M.w * uv.y + tr.y);
    if (domainType == 0) {
      uvk = fract(uvk);
    } else if (domainType == 1) {
      uvk.x = fract(uvk.x);
    }
    vec2 duv = uvk - domCenter;
    if (domainType == 0) {
      duv -= floor(duv + 0.5);
    } else if (domainType == 1) {
      duv.x -= floor(duv.x + 0.5);
    }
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
  float mask = 1.0;
  if (domainType == 1) mask = zFriezeMask(rawUv.y);
  else if (domainType == 2 && ros.x > 0.0) mask = zRosetteFlow(rawUv, ros);
  return mask * bestDet * seamFade * zStreamRaw(bestD * freq, t);
}
vec2 zSymCurlNoise(
  vec2 xm, float freq, float t, float eps, float seamWidth,
  vec4 invM, vec2 e1, vec2 e2, vec2 domCenter,
  int symCount, vec4 symM[12], vec2 symT[12], vec4 symA[12],
  int domainType, vec2 ros
) {
  float pL = zSymPsi(xm - vec2(eps, 0.0), freq, t, seamWidth, invM, e1, e2, domCenter, symCount, symM, symT, symA, domainType, ros);
  float pR = zSymPsi(xm + vec2(eps, 0.0), freq, t, seamWidth, invM, e1, e2, domCenter, symCount, symM, symT, symA, domainType, ros);
  float pB = zSymPsi(xm - vec2(0.0, eps), freq, t, seamWidth, invM, e1, e2, domCenter, symCount, symM, symT, symA, domainType, ros);
  float pT = zSymPsi(xm + vec2(0.0, eps), freq, t, seamWidth, invM, e1, e2, domCenter, symCount, symM, symT, symA, domainType, ros);
  return vec2(pT - pB, -(pR - pL)) / max(1e-5, 2.0 * eps * freq);
}
`;

const ZOOM_SHIFT_INIT_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uSelf;
uniform sampler2D uParent;
uniform sampler2D uPrevTex;
uniform ivec2 uSize;
uniform ivec2 uShiftTexels;
uniform int uForceInit;
uniform int uIsVel;
uniform float uParentRes;
uniform vec2 uOrigin;
uniform float uSpan;
uniform int uHasPrevChild;
uniform vec2 uPrevOrigin;
uniform float uPrevSpan;
uniform float uCurlScale;
uniform float uCascadeAmp;
uniform float uParentCrisp;
uniform float uVelBox;
uniform int uDomainType;
uniform vec2 uRosette;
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
` + ZOOM_DOMAIN_GLSL + SAMPLE_PARENT_GLSL + ZOOM_SYM_CURL_GLSL + `
void main() {
  ivec2 dst = ivec2(gl_FragCoord.xy);
  ivec2 src = dst + uShiftTexels;
  if (uForceInit == 0 && src.x >= 0 && src.x < uSize.x && src.y >= 0 && src.y < uSize.y) {
    o = texelFetch(uSelf, src, 0);
    return;
  }
  vec2 uv = (vec2(dst) + 0.5) / vec2(uSize);
  vec2 xm = uOrigin + uv * uSpan;
  vec2 rawUv = zWorldToRawUv(xm, uInv, uDomainType);
  if (!zIsInsideDomain(rawUv, uDomainType, uRosette)) {
    o = uIsVel != 0 ? vec4(0.0, 0.0, 0.0, 1.0) : vec4(0.0);
    return;
  }
  if (uHasPrevChild != 0) {
    vec2 prevUv = (xm - uPrevOrigin) / max(1e-6, uPrevSpan);
    float pad = max(0.02, 2.5 / float(uSize.x));
    float prevEdge = min(min(prevUv.x, 1.0 - prevUv.x), min(prevUv.y, 1.0 - prevUv.y));
    if (prevEdge > pad) {
      if (uIsVel != 0) {
        vec2 pv = textureLod(uPrevTex, prevUv, 0.0).xy;
        if (uDomainType == 1) pv *= zFriezeMask(rawUv.y);
        else if (uDomainType == 2 && uRosette.x > 0.0) pv *= zRosetteFlow(rawUv, uRosette);
        o = vec4(pv, 0.0, 1.0);
      } else {
        vec4 pc = sampleParentDyeCrisp(uPrevTex, prevUv, float(uSize.x), 2, 0.0);
        if (uDomainType == 1) pc *= zFriezeMask(rawUv.y);
        else if (uDomainType == 2 && uRosette.x > 0.0) pc *= zRosetteInk(rawUv, uRosette);
        o = pc;
      }
      return;
    }
  }
  vec2 pUv = zWrapDomainUv(rawUv, uDomainType);
  if (uIsVel != 0) {
    vec2 v = textureLod(uParent, pUv, 0.0).xy;
    if (uVelBox > 0.0) {
      // (one scale: the parent's flow, read as the mean over one of its own cells, so that the cells' edges do not show
      // in ink that is so much finer than they are)
      v = vec2(0.0);
      for (int j = -1; j <= 1; j++) {
        for (int i = -1; i <= 1; i++) {
          v += textureLod(uParent, zWrapDomainUv(rawUv + vec2(float(i), float(j)) * (uVelBox / 3.0), uDomainType), 0.0).xy;
        }
      }
      v /= 9.0;
    }
    float spd = length(v);
    if (spd > 1e-3 && uCascadeAmp > 0.0) {
      float freq = 14.0 / max(1e-4, uSpan);
      float eps = 0.004 * uSpan;
      float seamW = 0.025 * uSpan;
      vec2 cn = zSymCurlNoise(xm, freq, uTime, eps, seamW, uInv, uE1, uE2, uDomCenter, uSymCount, uSymM, uSymT, uSymA, uDomainType, uRosette);
      v += cn * (0.12 * spd * uCascadeAmp);
    }
    if (uDomainType == 1) v *= zFriezeMask(rawUv.y);
    else if (uDomainType == 2 && uRosette.x > 0.0) v *= zRosetteFlow(rawUv, uRosette);
    o = vec4(v, 0.0, 1.0);
    return;
  }
  vec4 col = sampleParentDyeCrisp(uParent, pUv, uParentRes, uDomainType, uParentCrisp);
  if (uDomainType == 1) col *= zFriezeMask(rawUv.y);
  else if (uDomainType == 2 && uRosette.x > 0.0) col *= zRosetteInk(rawUv, uRosette);
  o = col;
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
uniform float uVelSmooth;
uniform float uVelLock;
uniform float uTime;
uniform int uDomainType;
uniform vec2 uRosette;
uniform vec4 uInv;
uniform vec2 uE1;
uniform vec2 uE2;
uniform vec2 uDomCenter;
uniform int uSymCount;
uniform vec4 uSymM[12];
uniform vec2 uSymT[12];
uniform vec4 uSymA[12];
out vec4 o;
` + ZOOM_DOMAIN_GLSL + ZOOM_SYM_CURL_GLSL + `
void main() {
  vec2 uv = gl_FragCoord.xy * uTexelSize;
  vec2 xm = uOrigin + uv * uSpan;
  vec2 rawUv = zWorldToRawUv(xm, uInv, uDomainType);
  if (!zIsInsideDomain(rawUv, uDomainType, uRosette)) {
    o = vec4(0.0, 0.0, 0.0, 1.0);
    return;
  }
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

  // 2. Shear + dye-gradient-triggered symmetry-equivariant curl-noise cascade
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

  vec2 pUv = zWrapDomainUv(rawUv, uDomainType);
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
    vec2 cn = zSymCurlNoise(xm, freq, uTime, eps, seamW, uInv, uE1, uE2, uDomCenter, uSymCount, uSymM, uSymT, uSymA, uDomainType, uRosette);
    float amp = uCascadeAmp * clamp(flowRef, 0.35, 3.2);
    cascadeDelta = cn * (activity * amp * uDt);
    float cl = length(cascadeDelta);
    if (cl > maxStep) cascadeDelta *= maxStep / cl;
  }

  vel += confDelta + cascadeDelta;
  if (uVelSmooth > 1e-4) {
    vec2 vAvg = 0.25 * (vL + vR + vB + vT);
    vel = mix(vel, vAvg, clamp(uVelSmooth, 0.0, 0.25));
  }

  // 3. Low-frequency parent velocity anchoring + seamless border relaxation
  vec2 r = 5.0 * uTexelSize;
  vec2 velSmooth = 0.2 * (
    vel +
    texture(uVelocity, clamp(uv + vec2(r.x, 0.0), 0.0, 1.0)).xy +
    texture(uVelocity, clamp(uv - vec2(r.x, 0.0), 0.0, 1.0)).xy +
    texture(uVelocity, clamp(uv + vec2(0.0, r.y), 0.0, 1.0)).xy +
    texture(uVelocity, clamp(uv - vec2(0.0, r.y), 0.0, 1.0)).xy
  );
  vec2 targetLow = mix(velSmooth, parentVel, clamp(max(3.4 * uDt, uVelLock), 0.0, 0.85));
  vel = targetLow + (vel - velSmooth) * 0.992;

  float edgeDist = min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y));
  float wEdge = 1.0 - smoothstep(0.0, 0.08, edgeDist);
  vel = mix(vel, parentVel, wEdge * 0.65);

  if (uDomainType == 1) vel *= zFriezeMask(rawUv.y);
  else if (uDomainType == 2 && uRosette.x > 0.0) vel *= zRosetteFlow(rawUv, uRosette);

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
uniform int uDomainType;
uniform vec2 uRosette;
uniform float uDyeLock;
uniform float uAnchorRate;
uniform float uParentCrisp;
out vec4 o;
` + ZOOM_DOMAIN_GLSL + SAMPLE_PARENT_GLSL + `
void main() {
  vec2 uv = gl_FragCoord.xy * uTexelSize;
  vec2 v0 = texture(uVelocity, uv).xy;
  vec2 uvMid = clamp(uv - (0.5 * uDt * uInvSpan) * v0, vec2(0.5 * uTexelSize), vec2(1.0) - 0.5 * uTexelSize);
  vec2 vMid = texture(uVelocity, uvMid).xy;
  vec2 uvPrev = clamp(uv - (uDt * uInvSpan) * vMid, vec2(0.5 * uTexelSize), vec2(1.0) - 0.5 * uTexelSize);
  vec4 cur = clamp(uDissip * texture(uDye, uvPrev), vec4(0.0), vec4(1.0));
  if (uAnchorParent != 0) {
    vec2 xm = uOrigin + uv * uSpan;
    vec2 rawUv = zWorldToRawUv(xm, uInv, uDomainType);
    if (!zIsInsideDomain(rawUv, uDomainType, uRosette)) {
      o = vec4(0.0);
      return;
    }
    vec2 pUv = zWrapDomainUv(rawUv, uDomainType);
    vec4 parentCol = sampleParentDyeCrisp(uParentDye, pUv, uParentRes, uDomainType, uParentCrisp);
    vec2 r = max(10.0 * uTexelSize, vec2(0.006));
    vec4 dyeSmooth = 0.2 * (
      cur +
      texture(uDye, clamp(uv + vec2(r.x, 0.0), 0.0, 1.0)) +
      texture(uDye, clamp(uv - vec2(r.x, 0.0), 0.0, 1.0)) +
      texture(uDye, clamp(uv + vec2(0.0, r.y), 0.0, 1.0)) +
      texture(uDye, clamp(uv - vec2(0.0, r.y), 0.0, 1.0))
    );
    cur = clamp(cur + (parentCol - dyeSmooth) * clamp(max(uAnchorRate * uDt, uDyeLock), 0.0, 0.78), vec4(0.0), vec4(1.0));
    float edgeDist = min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y));
    float wEdge = 1.0 - smoothstep(0.0, 0.07, edgeDist);
    cur = mix(cur, parentCol, wEdge * 0.55);
    if (uDomainType == 1) cur *= zFriezeMask(rawUv.y);
    else if (uDomainType == 2 && uRosette.x > 0.0) cur *= zRosetteInk(rawUv, uRosette);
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
uniform int uDomainType;
uniform vec2 uRosette;
uniform float uDyeLock;
uniform float uAnchorRate;
uniform float uParentCrisp;
out vec4 o;
` + ZOOM_DOMAIN_GLSL + SAMPLE_PARENT_GLSL + `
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
  vec2 rawUv = zWorldToRawUv(xm, uInv, uDomainType);
  if (!zIsInsideDomain(rawUv, uDomainType, uRosette)) {
    o = vec4(0.0);
    return;
  }
  vec2 pUv = zWrapDomainUv(rawUv, uDomainType);
  vec4 parentCol = sampleParentDyeCrisp(uParentDye, pUv, uParentRes, uDomainType, uParentCrisp);
  vec2 r = max(10.0 * uTexelSize, vec2(0.006));
  vec4 dyeSmooth = 0.2 * (
    cur +
    texture(uDyeHat, clamp(uv + vec2(r.x, 0.0), 0.0, 1.0)) +
    texture(uDyeHat, clamp(uv - vec2(r.x, 0.0), 0.0, 1.0)) +
    texture(uDyeHat, clamp(uv + vec2(0.0, r.y), 0.0, 1.0)) +
    texture(uDyeHat, clamp(uv - vec2(0.0, r.y), 0.0, 1.0))
  );
  cur = clamp(cur + (parentCol - dyeSmooth) * clamp(max(uAnchorRate * uDt, uDyeLock), 0.0, 0.78), vec4(0.0), vec4(1.0));
  float edgeDist = min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y));
  float wEdge = 1.0 - smoothstep(0.0, 0.07, edgeDist);
  cur = mix(cur, parentCol, wEdge * 0.55);
  if (uDomainType == 1) cur *= zFriezeMask(rawUv.y);
  else if (uDomainType == 2 && uRosette.x > 0.0) cur *= zRosetteInk(rawUv, uRosette);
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

const ZOOM_SPLAT_VEL_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uTarget;
uniform ivec2 uSize;
uniform vec2 uOrigin;
uniform float uSpan;
uniform int uDomainType;
uniform vec2 uRosette;
uniform vec4 uInv;
uniform vec2 uE1;
uniform vec2 uE2;
uniform int uSymCount;
uniform vec4 uSymM[12];
uniform vec2 uSymT[12];
uniform vec4 uSymA[12];
uniform int uSplatCount;
uniform vec4 uSplatUVR[16];
uniform vec2 uSplatVel[16];
out vec4 o;
` + ZOOM_DOMAIN_GLSL + `
void main() {
  ivec2 ij = ivec2(gl_FragCoord.xy);
  vec2 uv = (vec2(ij) + 0.5) / vec2(uSize);
  vec2 xm = uOrigin + uv * uSpan;
  vec2 rawUv = zWorldToRawUv(xm, uInv, uDomainType);
  if (!zIsInsideDomain(rawUv, uDomainType, uRosette)) {
    o = vec4(0.0, 0.0, 0.0, 1.0);
    return;
  }
  vec2 uvDom = zWrapDomainUv(rawUv, uDomainType);
  vec2 vel = texelFetch(uTarget, ij, 0).xy;
  float minR = 1.15 * (uSpan / float(uSize.x));
  for (int i = 0; i < 16; i++) {
    if (i >= uSplatCount) break;
    vec4 sr = uSplatUVR[i];
    vec2 sv = uSplatVel[i];
    float rEff = max(sr.z, minR);
    float r2Inv = 1.0 / max(1e-6, rEff * rEff);
    for (int k = 0; k < 12; k++) {
      if (k >= uSymCount) break;
      vec4 M = uSymM[k];
      vec2 t = uSymT[k];
      vec4 A = uSymA[k];
      vec2 uvSym = vec2(M.x * sr.x + M.y * sr.y + t.x, M.z * sr.x + M.w * sr.y + t.y);
      if (uDomainType == 0) uvSym = fract(uvSym);
      else if (uDomainType == 1) uvSym.x = fract(uvSym.x);
      vec2 duv = uvDom - uvSym;
      if (uDomainType == 0) { duv.x -= floor(duv.x + 0.5); duv.y -= floor(duv.y + 0.5); }
      else if (uDomainType == 1) { duv.x -= floor(duv.x + 0.5); }
      vec2 d = duv.x * uE1 + duv.y * uE2;
      float arg = dot(d, d) * r2Inv;
      if (arg < 14.0) {
        vec2 vSym = vec2(A.x * sv.x + A.y * sv.y, A.z * sv.x + A.w * sv.y);
        vel += exp(-arg) * vSym;
      }
    }
  }
  if (uDomainType == 1) vel *= zFriezeMask(rawUv.y);
  else if (uDomainType == 2 && uRosette.x > 0.0) vel *= zRosetteFlow(rawUv, uRosette);
  float sp = length(vel);
  if (!(sp >= 0.0)) vel = vec2(0.0);
  else if (sp > 28.0) vel *= 28.0 / sp;
  o = vec4(vel, 0.0, 1.0);
}`;

const ZOOM_SPLAT_DYE_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uTarget;
uniform ivec2 uSize;
uniform vec2 uOrigin;
uniform float uSpan;
uniform int uDomainType;
uniform vec2 uRosette;
uniform vec4 uInv;
uniform vec2 uE1;
uniform vec2 uE2;
uniform int uSymCount;
uniform vec4 uSymM[12];
uniform vec2 uSymT[12];
uniform int uSplatCount;
uniform vec4 uSplatUVR[16];
uniform vec4 uSplatColH[16];
out vec4 o;
` + ZOOM_DOMAIN_GLSL + `
void main() {
  ivec2 ij = ivec2(gl_FragCoord.xy);
  vec2 uv = (vec2(ij) + 0.5) / vec2(uSize);
  vec2 xm = uOrigin + uv * uSpan;
  vec2 rawUv = zWorldToRawUv(xm, uInv, uDomainType);
  if (!zIsInsideDomain(rawUv, uDomainType, uRosette)) {
    o = vec4(0.0);
    return;
  }
  vec2 uvDom = zWrapDomainUv(rawUv, uDomainType);
  vec4 cur = texelFetch(uTarget, ij, 0);
  float minR = 0.85 * (uSpan / float(uSize.x));
  float friezeMask = uDomainType == 1 ? zFriezeMask(rawUv.y) : 1.0;
  float rosMask = (uDomainType == 2 && uRosette.x > 0.0) ? zRosetteInk(rawUv, uRosette) : 1.0;
  for (int i = 0; i < 16; i++) {
    if (i >= uSplatCount) break;
    vec4 sr = uSplatUVR[i];
    vec4 colH = uSplatColH[i];
    float isHard = colH.w >= 0.5 ? 1.0 : 0.0;
    float alphaGain = colH.w >= 0.5 ? 1.0 : max(0.5, 1.0 + colH.w);
    float rEff = max(sr.w, minR);
    float r2Inv = 1.0 / max(1e-6, rEff * rEff);
    float wSum = 0.0;
    for (int k = 0; k < 12; k++) {
      if (k >= uSymCount) break;
      vec4 M = uSymM[k];
      vec2 t = uSymT[k];
      vec2 uvSym = vec2(M.x * sr.x + M.y * sr.y + t.x, M.z * sr.x + M.w * sr.y + t.y);
      if (uDomainType == 0) uvSym = fract(uvSym);
      else if (uDomainType == 1) uvSym.x = fract(uvSym.x);
      vec2 duv = uvDom - uvSym;
      if (uDomainType == 0) { duv.x -= floor(duv.x + 0.5); duv.y -= floor(duv.y + 0.5); }
      else if (uDomainType == 1) { duv.x -= floor(duv.x + 0.5); }
      vec2 d = duv.x * uE1 + duv.y * uE2;
      float arg = dot(d, d) * r2Inv;
      if (isHard > 0.5) {
        if (arg < 1.0) wSum += 1.0 - smoothstep(0.42, 1.0, arg);
      } else if (arg < 14.0) {
        wSum += exp(-arg);
      }
    }
    wSum = min(1.2, wSum) * friezeMask * rosMask;
    if (wSum > 1e-5) {
      float coreMix = smoothstep(0.24, 0.80, wSum);
      float effRate = isHard > 0.5 ? 0.14 : mix(0.42, 1.55, coreMix);
      float alpha = clamp(1.0 - exp(-wSum * effRate), 0.0, 1.0);
      vec3 boostedCol = mix(colH.rgb, max(colH.rgb, vec3(0.99)), smoothstep(0.06, 0.36, wSum) * clamp(1.05 * max(0.0, alphaGain - 1.0), 0.0, 0.50));
      vec3 srcRgb = clamp(boostedCol, 0.0, 1.0) * alpha;
      cur.rgb = clamp(srcRgb + cur.rgb * (1.0 - alpha), 0.0, 1.0);
      cur.a = clamp(alpha + cur.a * (1.0 - alpha), 0.0, 1.0);
    }
  }
  o = cur;
}`;

export const ZOOM_SPLAT_SHADERS = Object.freeze({
  ZOOM_SPLAT_VEL_FS,
  ZOOM_SPLAT_DYE_FS,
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
  if (!(span > 0) || safeWant > span * 1.03 || safeWant < span * 0.62) {
    const step = Math.ceil(4 * Math.log2(safeWant));
    span = Math.pow(2, step / 4);
  }
  const simDx = span / simRes;
  const ox = Math.round((camX - 0.5 * span) / simDx) * simDx;
  const oy = Math.round((camY - 0.5 * span) / simDx) * simDx;
  return { originX: ox, originY: oy, span, simDx };
}

/**
 * Create the lazily-allocated nested fine-scale Euclidean wallpaper zoom solver.
 */
export function createFluidZoomGL(gl, { velFmt, dyeFmt, scalarFmt, isPhone = false, dyeRes = null, perf = null, staggered = false } = {}) {
  const SIM_RES = isPhone ? 128 : 256;
  const DYE_RES = Number.isFinite(dyeRes) && dyeRes >= 256 ? Math.round(dyeRes) : 1024;
  const DYE_PER_SIM = DYE_RES / SIM_RES; // Exact integer (4 on 1024/256, 8 on 2048/256 or 1024/128)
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

  const CORE_FS_LIST = [
    ZOOM_SHIFT_INIT_FS,
    ZOOM_CURL_FS,
    ZOOM_VORTICITY_CASCADE_FS,
    ZOOM_DIV_FS,
    ZOOM_PRESSURE_FS,
    ZOOM_GRAD_SUB_FS,
    ZOOM_ADVECT_VEL_FS,
    ZOOM_ADVECT_DYE_FS,
    ZOOM_MACCORMACK_DYE_FS,
  ];
  let pendingBatch = staggered ? [] : startBatch(CORE_FS_LIST);
  let compiledQueued = staggered ? 0 : CORE_FS_LIST.length;
  let compiledCore = new Array(CORE_FS_LIST.length);
  let linkedCoreCount = 0;
  let fboWarmStep = 0;
  let ready = false;
  let failed = false;
  let shiftInitP = null, curlP = null, vorticityP = null, divP = null;
  let pressureP = null, gradSubP = null, advectVelP = null, advectDyeP = null, macCormackDyeP = null;
  let splatVelP = null, splatDyeP = null;
  let pendingSplatBatch = null;
  let splatFailed = false;
  let allPrograms = [];
  let vel = null, dye = null, pressure = null, curlFbo = null, divFbo = null, dyeTmpFbo = null;

  function linkCompiledItem({ prog, vs, fs }) {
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
  }

  function allocateNextFboStep() {
    if (fboWarmStep === 0) { vel = createDoubleFbo(SIM_RES, velFmt); fboWarmStep = 1; return false; }
    if (fboWarmStep === 1) { dye = createDoubleFbo(DYE_RES, dyeFmt); fboWarmStep = 2; return false; }
    if (fboWarmStep === 2) { pressure = createDoubleFbo(SIM_RES, scalarFmt); fboWarmStep = 3; return false; }
    if (fboWarmStep === 3) {
      curlFbo = createFbo(SIM_RES, scalarFmt, gl.NEAREST);
      divFbo = createFbo(SIM_RES, scalarFmt, gl.NEAREST);
      dyeTmpFbo = createFbo(DYE_RES, dyeFmt);
      fboWarmStep = 4;
      return true;
    }
    return true;
  }

  function assignCorePrograms() {
    [
      shiftInitP, curlP, vorticityP, divP, pressureP, gradSubP,
      advectVelP, advectDyeP, macCormackDyeP,
    ] = compiledCore;
    allPrograms = compiledCore.slice();
  }

  function cleanupCorePending() {
    if (pendingBatch) {
      for (const item of pendingBatch) {
        if (!item) continue;
        if (item.vs) { try { gl.deleteShader(item.vs); } catch { /* ignore */ } }
        if (item.fs) { try { gl.deleteShader(item.fs); } catch { /* ignore */ } }
        if (item.prog) { try { gl.deleteProgram(item.prog); } catch { /* ignore */ } }
      }
      pendingBatch = null;
    }
    if (!allPrograms.length) {
      for (const p of compiledCore) {
        if (p && p.prog) { try { gl.deleteProgram(p.prog); } catch { /* ignore */ } }
      }
      compiledCore.fill(null);
    }
  }

  function finalizeBatch(stepped = false, linkLimit = Infinity) {
    if (ready) return true;
    if (!pendingBatch) return false;
    try {
      if (linkedCoreCount < CORE_FS_LIST.length) {
        let linkedThisCall = 0;
        while (linkedCoreCount < CORE_FS_LIST.length && linkedThisCall < linkLimit) {
          const item = pendingBatch[linkedCoreCount];
          if (hasParallelCompile && stepped && linkLimit < Infinity
            && !gl.getProgramParameter(item.prog, parallelExt.COMPLETION_STATUS_KHR)) {
            return false;
          }
          compiledCore[linkedCoreCount] = linkCompiledItem(item);
          pendingBatch[linkedCoreCount] = null;
          linkedCoreCount++;
          linkedThisCall++;
        }
        if (linkedCoreCount < CORE_FS_LIST.length) return false;
        pendingBatch = [];
        assignCorePrograms();
        if (stepped && linkLimit === 1) return false;
      }
      if (stepped) {
        if (!allocateNextFboStep()) return false;
      } else {
        while (!allocateNextFboStep()) { /* allocate all */ }
      }
      pendingBatch = null;
      ready = true;
      return true;
    } catch (err) {
      failed = true;
      cleanupCorePending();
      if (!hasParallelCompile) throw err;
      return false;
    }
  }

  function warmSplatStep(budget = 1) {
    if ((splatVelP && splatDyeP) || splatFailed || (!ready && !hasParallelCompile) || failed) return !!(splatVelP && splatDyeP);
    try {
      if (!pendingSplatBatch) {
        pendingSplatBatch = startBatch([ZOOM_SPLAT_VEL_FS, ZOOM_SPLAT_DYE_FS]);
        return false;
      }
      const limit = Math.max(1, budget | 0);
      let linked = 0;
      while (pendingSplatBatch.length > 0 && linked < limit) {
        const item = pendingSplatBatch[0];
        if (hasParallelCompile && !gl.getProgramParameter(item.prog, parallelExt.COMPLETION_STATUS_KHR)) {
          return false;
        }
        pendingSplatBatch.shift();
        const compiled = linkCompiledItem(item);
        if (!splatVelP) splatVelP = compiled;
        else splatDyeP = compiled;
        linked++;
      }
      if (pendingSplatBatch.length === 0) pendingSplatBatch = null;
      return !!(splatVelP && splatDyeP);
    } catch {
      splatFailed = true;
      if (pendingSplatBatch) {
        for (const item of pendingSplatBatch) {
          if (item.vs) { try { gl.deleteShader(item.vs); } catch { /* ignore */ } }
          if (item.fs) { try { gl.deleteShader(item.fs); } catch { /* ignore */ } }
          if (item.prog) { try { gl.deleteProgram(item.prog); } catch { /* ignore */ } }
        }
        pendingSplatBatch = null;
      }
      return false;
    }
  }

  function warmStep(budget = 2) {
    if (ready) {
      warmSplatStep(budget);
      return true;
    }
    if (failed) return false;
    const b = Math.max(1, budget | 0);
    if (compiledQueued < CORE_FS_LIST.length) {
      const end = Math.min(CORE_FS_LIST.length, compiledQueued + b);
      for (let i = compiledQueued; i < end; i++) {
        pendingBatch.push(startBatch([CORE_FS_LIST[i]])[0]);
      }
      compiledQueued = end;
      if (hasParallelCompile && compiledQueued >= CORE_FS_LIST.length && !pendingSplatBatch && !(splatVelP && splatDyeP)) {
        pendingSplatBatch = startBatch([ZOOM_SPLAT_VEL_FS, ZOOM_SPLAT_DYE_FS]);
      }
      return false;
    }
    if (hasParallelCompile && !pendingSplatBatch && !(splatVelP && splatDyeP) && !splatFailed) {
      pendingSplatBatch = startBatch([ZOOM_SPLAT_VEL_FS, ZOOM_SPLAT_DYE_FS]);
    }
    if (b >= 2 && hasParallelCompile && linkedCoreCount < CORE_FS_LIST.length) {
      for (let i = linkedCoreCount; i < pendingBatch.length; i++) {
        if (!gl.getProgramParameter(pendingBatch[i].prog, parallelExt.COMPLETION_STATUS_KHR)) {
          return false;
        }
      }
    }
    const coreDone = finalizeBatch(true, b === 1 ? 1 : Infinity);
    if (coreDone && hasParallelCompile) warmSplatStep(b);
    return coreDone;
  }

  function pollReady() {
    if (ready) {
      if (hasParallelCompile) warmSplatStep(2);
      return true;
    }
    if (failed) return false;
    while (compiledQueued < CORE_FS_LIST.length) {
      pendingBatch.push(startBatch([CORE_FS_LIST[compiledQueued]])[0]);
      compiledQueued++;
    }
    if (hasParallelCompile && !pendingSplatBatch && !(splatVelP && splatDyeP) && !splatFailed) {
      pendingSplatBatch = startBatch([ZOOM_SPLAT_VEL_FS, ZOOM_SPLAT_DYE_FS]);
    }
    if (!pendingBatch && linkedCoreCount < CORE_FS_LIST.length) return false;
    if (hasParallelCompile && linkedCoreCount < CORE_FS_LIST.length) {
      for (let i = linkedCoreCount; i < pendingBatch.length; i++) {
        if (!gl.getProgramParameter(pendingBatch[i].prog, parallelExt.COMPLETION_STATUS_KHR)) {
          return false;
        }
      }
    }
    const ok = finalizeBatch(false, Infinity);
    if (ok && hasParallelCompile) warmSplatStep(2);
    return ok;
  }

  // Without KHR_parallel_shader_compile and non-staggered (e.g. unit tests), finalize immediately.
  if (!hasParallelCompile && !staggered) finalizeBatch(false);

  const BLEND_TAU = 0.28;
  const DETAIL_TAU = 0.45;
  const MIN_DWELL_S = 0.55;
  let valid = false;
  let active = false;
  let blendAlpha = 0;
  let targetBlend = 0;
  let detailTimer = 0;
  let stateAge = MIN_DWELL_S;
  let domainKey = null;
  let originX = 0;
  let originY = 0;
  let span = 0;
  let lastFbo = null;
  let pendingTransition = null;
  let needsStepAfterShift = false;
  const splatUvrBuf = new Float32Array(16 * 4);
  const splatVelBuf = new Float32Array(16 * 2);
  const splatColHBuf = new Float32Array(16 * 4);

  function ensureSplatProgs() {
    if (splatVelP && splatDyeP) return true;
    if (!ready || failed || splatFailed) return false;
    if (hasParallelCompile) {
      return warmSplatStep(2);
    }
    const batch = pendingSplatBatch || startBatch([ZOOM_SPLAT_VEL_FS, ZOOM_SPLAT_DYE_FS]);
    pendingSplatBatch = null;
    try {
      for (const item of batch) {
        const compiled = linkCompiledItem(item);
        if (!splatVelP) splatVelP = compiled;
        else splatDyeP = compiled;
      }
      return !!(splatVelP && splatDyeP);
    } catch {
      splatFailed = true;
      for (const item of batch) {
        if (item.vs) { try { gl.deleteShader(item.vs); } catch { /* ignore */ } }
        if (item.fs) { try { gl.deleteShader(item.fs); } catch { /* ignore */ } }
        if (item.prog) { try { gl.deleteProgram(item.prog); } catch { /* ignore */ } }
      }
      return false;
    }
  }

  function quintic01(t) {
    const p = Math.max(0, Math.min(1, t));
    return p * p * p * (p * (p * 6 - 15) + 10);
  }

  function detailWeightNow() {
    return quintic01(detailTimer / DETAIL_TAU);
  }

  function lockFactorNow() {
    const dw = detailWeightNow();
    if (dw >= 0.25) return 0;
    const s = dw / 0.25;
    return 1 - s * s * (3 - 2 * s);
  }

  const symMBuf = new Float32Array(12 * 4);
  const symTBuf = new Float32Array(12 * 2);
  const symABuf = new Float32Array(12 * 4);
  let cachedSymCount = 1;
  let cachedDomainType = 0;
  let cachedRosette = [0, 0];
  let cachedInv = [1, 0, 0, 1];
  let cachedE1 = [1, 0];
  let cachedE2 = [0, 1];
  let cachedDomCenter = [0.5, 0.5];
  let curViscosity = 0.5;
  let curBaseVelFade = 0.985;
  let curBaseCurl = 28.0;
  // One scale (his note of Tue 8 Dec 2026; fluid-quality.js, ONE_SCALE): with `multiscale` off this window makes no
  // eddies of its own. Its flow is the parent's, read afresh at every step, and only its ink is its own: the parent's
  // flow draws it out, as fine as this grid is.
  let multiscale = true;
  const ANCHOR_RATE = 0.85, PARENT_CRISP = 0.45;   // (what the eddies' own window has always run on)
  const anchorRateNow = () => (multiscale ? ANCHOR_RATE : ONE_SCALE.anchorRate);
  const parentCrispNow = () => (multiscale ? PARENT_CRISP : ONE_SCALE.parentCrisp);

  function advanceBlend(dt) {
    if (!(dt > 0)) return;
    stateAge = Math.min(10, stateAge + dt);
    const k = 1 - Math.exp(-dt / BLEND_TAU);
    blendAlpha += (targetBlend - blendAlpha) * k;
    if (blendAlpha < 0) blendAlpha = 0;
    else if (blendAlpha > 1) blendAlpha = 1;
    if (targetBlend > 0.001) {
      detailTimer = Math.min(DETAIL_TAU, detailTimer + dt);
    } else {
      detailTimer = Math.max(0, detailTimer - dt);
    }
  }

  function smoothCurlScale() {
    const b = Math.max(0, Math.min(1, blendAlpha));
    return b * b * (3 - 2 * b);
  }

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
    cachedDomainType = domain.frieze ? 1 : domain.rosette ? 2 : 0;
    const ro = domain.rosette || null;
    cachedRosette = ro ? [0.5 * (ro.rim ?? 0.96), 0.5 * (ro.fade ?? 0.9)] : [0, 0];
    cachedInv = domain.inv || [1, 0, 0, 1];
    cachedE1 = domain.e1 || [1, 0];
    cachedE2 = domain.e2 || [0, 1];
    if (cachedDomainType === 2) {
      cachedDomCenter = cachedSymCount === 1
        ? [0.5, 0.5]
        : (domain.domCenter || domain.uv0 || [0.5, 0.71]);
    } else {
      cachedDomCenter = domain.domCenter || domain.uv0 || [0.5, 0.5];
    }
  }

  function bindSymUniforms(u) {
    gl.uniform1i(u.uDomainType, cachedDomainType);
    gl.uniform2f(u.uRosette, cachedRosette[0], cachedRosette[1]);
    gl.uniform4f(u.uInv, cachedInv[0], cachedInv[1], cachedInv[2], cachedInv[3]);
    gl.uniform2f(u.uE1, cachedE1[0], cachedE1[1]);
    gl.uniform2f(u.uE2, cachedE2[0], cachedE2[1]);
    gl.uniform2f(u.uDomCenter, cachedDomCenter[0], cachedDomCenter[1]);
    gl.uniform1i(u.uSymCount, cachedSymCount);
    gl.uniform4fv(u.uSymM, symMBuf);
    gl.uniform2fv(u.uSymT, symTBuf);
    gl.uniform4fv(u.uSymA, symABuf);
  }

  function setUniform2i(loc, x, y) {
    if (loc === undefined || loc === null) return;
    if (typeof gl.uniform2i === 'function') gl.uniform2i(loc, x, y);
    else if (typeof gl.uniform2iv === 'function') gl.uniform2iv(loc, [x, y]);
    else if (typeof gl.uniform2f === 'function') gl.uniform2f(loc, x, y);
  }

  function blit(fbo, size) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.viewport(0, 0, size, size);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    lastFbo = fbo;
    if (perfHooks) perfHooks.addCount('fboPasses', 1);
  }

  function runShiftInit(targetDbl, parentTex, size, shiftX, shiftY, forceInit, isVel, parentRes, simTime, prevChild, plain = false) {
    gl.useProgram(shiftInitP.prog);
    gl.uniform1i(shiftInitP.u.uSelf, targetDbl.read.attach(0));
    gl.uniform1i(shiftInitP.u.uParent, parentTex.attach(1));
    gl.uniform1i(shiftInitP.u.uPrevTex, targetDbl.read.attach(2));
    setUniform2i(shiftInitP.u.uSize, size, size);
    setUniform2i(shiftInitP.u.uShiftTexels, shiftX, shiftY);
    gl.uniform1i(shiftInitP.u.uForceInit, forceInit ? 1 : 0);
    gl.uniform1i(shiftInitP.u.uIsVel, isVel ? 1 : 0);
    gl.uniform1f(shiftInitP.u.uParentRes, parentRes);
    gl.uniform2f(shiftInitP.u.uOrigin, originX, originY);
    gl.uniform1f(shiftInitP.u.uSpan, span);
    gl.uniform1i(shiftInitP.u.uHasPrevChild, prevChild ? 1 : 0);
    gl.uniform2f(shiftInitP.u.uPrevOrigin, prevChild ? prevChild.originX : 0, prevChild ? prevChild.originY : 0);
    gl.uniform1f(shiftInitP.u.uPrevSpan, prevChild ? prevChild.span : 0);
    gl.uniform1f(shiftInitP.u.uCurlScale, smoothCurlScale());
    if (shiftInitP.u.uParentCrisp !== undefined && shiftInitP.u.uParentCrisp !== null) gl.uniform1f(shiftInitP.u.uParentCrisp, parentCrispNow());
    if (shiftInitP.u.uVelBox !== undefined && shiftInitP.u.uVelBox !== null) {
      const pw = (parentTex && (parentTex.w || parentTex.width || parentTex.size)) || 0;   // (how many cells the parent's flow has across)
      gl.uniform1f(shiftInitP.u.uVelBox, (isVel && !multiscale && ONE_SCALE.velBox > 0 && pw > 0) ? ONE_SCALE.velBox / pw : 0);
    }
    if (shiftInitP.u.uCascadeAmp !== undefined && shiftInitP.u.uCascadeAmp !== null) {
      const vtInit = resolveViscosityTuning({
        velFade: curBaseVelFade,
        curl: curBaseCurl,
        viscosity: curViscosity,
        simRes: SIM_RES,
      });
      gl.uniform1f(shiftInitP.u.uCascadeAmp, (plain || !multiscale) ? 0 : vtInit.cascadeScale * smoothCurlScale());
    }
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
    isSplatReady: () => !!(splatVelP && splatDyeP),
    pollReady,
    warmStep,
    setTuning(t = null) {
      if (t == null) {
        curViscosity = 0.5;
        curBaseVelFade = 0.985;
        curBaseCurl = 28.0;
        return;
      }
      if (Number.isFinite(t.viscosity)) curViscosity = Math.max(0, Math.min(1, t.viscosity));
      if (Number.isFinite(t.velFade)) curBaseVelFade = Math.max(0.9, Math.min(1, t.velFade));
      if (Number.isFinite(t.curl)) curBaseCurl = Math.max(0, Math.min(60, t.curl));
      if (typeof t.multiscale === 'boolean') multiscale = t.multiscale;
    },
    isMultiscale: () => multiscale,
    isActive: () => ready && active && valid && (blendAlpha >= 0.005 || targetBlend > 0.001),
    needsStep: () => needsStepAfterShift,
    blendWeight: () => (ready && active && valid ? blendAlpha : 0),
    detailWeight: () => (ready && active && valid ? detailWeightNow() : 0),
    rect: () => ({ originX, originY, span, invSpan: span > 0 ? 1 / span : 0 }),
    dyeTex: () => (dye ? dye.read : null),
    lastWrittenFbo: () => lastFbo,
    setPerf(p) { perfHooks = p || null; },
    didTransition() {
      const t = pendingTransition;
      pendingTransition = null;
      return t;
    },
    effectivePpt(scaleE, dpr = 1) {
      if (!ready || !active || !valid || !(span > 0) || !(scaleE > 0) || !(dpr > 0)) return 0;
      return (span / DYE_RES) * scaleE * dpr;
    },

    invalidate() {
      valid = false;
      active = false;
      blendAlpha = 0;
      targetBlend = 0;
      detailTimer = 0;
      stateAge = MIN_DWELL_S;
      span = 0;
      domainKey = null;
      lastFbo = null;
      pendingTransition = null;
      needsStepAfterShift = false;
    },

    applySplatBatch(queue) {
      if (!ready || !active || !valid || !Array.isArray(queue) || queue.length === 0) return false;
      if (!ensureSplatProgs()) return false;
      gl.disable(gl.SCISSOR_TEST);
      gl.disable(gl.BLEND);
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.CULL_FACE);
      gl.bindVertexArray(emptyVao);

      let didAny = false;
      let count = 0;
      let hasPush = false;
      const flushChunk = () => {
        if (count <= 0) return;
        // (one scale: a push goes to the parent alone, and this window reads the parent's flow at its next step)
        if (hasPush && multiscale) {
          gl.useProgram(splatVelP.prog);
          gl.uniform1i(splatVelP.u.uTarget, vel.read.attach(0));
          setUniform2i(splatVelP.u.uSize, SIM_RES, SIM_RES);
          gl.uniform2f(splatVelP.u.uOrigin, originX, originY);
          gl.uniform1f(splatVelP.u.uSpan, span);
          bindSymUniforms(splatVelP.u);
          gl.uniform1i(splatVelP.u.uSplatCount, count);
          gl.uniform4fv(splatVelP.u.uSplatUVR, splatUvrBuf);
          gl.uniform2fv(splatVelP.u.uSplatVel, splatVelBuf);
          blit(vel.write.fbo, SIM_RES);
          vel.swap();
        }
        gl.useProgram(splatDyeP.prog);
        gl.uniform1i(splatDyeP.u.uTarget, dye.read.attach(0));
        setUniform2i(splatDyeP.u.uSize, DYE_RES, DYE_RES);
        gl.uniform2f(splatDyeP.u.uOrigin, originX, originY);
        gl.uniform1f(splatDyeP.u.uSpan, span);
        bindSymUniforms(splatDyeP.u);
        gl.uniform1i(splatDyeP.u.uSplatCount, count);
        gl.uniform4fv(splatDyeP.u.uSplatUVR, splatUvrBuf);
        gl.uniform4fv(splatDyeP.u.uSplatColH, splatColHBuf);
        blit(dye.write.fbo, DYE_RES);
        dye.swap();
        didAny = true;
        count = 0;
        hasPush = false;
      };

      for (let i = 0; i < queue.length; i++) {
        const pkt = queue[i];
        if (!pkt || pkt.kind !== 'E') continue;
        if (count >= 16) flushChunk();
        const uv = pkt.uv || [0.5, 0.5];
        const v = pkt.v || [0, 0];
        const col = pkt.color || [0.3, 0.85, 0.8];
        const r = pkt.radius || 0.14;
        const dr = pkt.dyeRadius || r;
        const push = !pkt.inkOnly;
        if (push) hasPush = true;
        const o4 = count * 4;
        const o2 = count * 2;
        splatUvrBuf[o4] = uv[0];
        splatUvrBuf[o4 + 1] = uv[1];
        splatUvrBuf[o4 + 2] = r;
        splatUvrBuf[o4 + 3] = dr;
        splatVelBuf[o2] = push ? v[0] : 0;
        splatVelBuf[o2 + 1] = push ? v[1] : 0;
        splatColHBuf[o4] = col[0];
        splatColHBuf[o4 + 1] = col[1];
        splatColHBuf[o4 + 2] = col[2];
        splatColHBuf[o4 + 3] = push ? Math.min(0.48, Math.max(-0.4, (pkt.alphaGain || 1) - 1)) : 1.0;
        count++;
      }
      if (count > 0) flushChunk();
      return didAny;
    },

    /**
     * Synchronize the nested child window with the current Euclidean camera (wallpaper, frieze, or rosette).
     * Returns whether the child cascade is active and ready to step/composite.
     */
    syncWindow(domain, { camX, camY, wantSpan, zoom = 1, dt = 0, parentVelTex, parentDyeTex, parentDyeRes, simTime = 0, forceFadeOut = false }) {
      if (!domain || domain.kind !== 'E') {
        active = false;
        valid = false;
        blendAlpha = 0;
        targetBlend = 0;
        stateAge = MIN_DWELL_S;
        span = 0;
        domainKey = null;
        pendingTransition = null;
        return false;
      }
      if (!pollReady()) {
        active = false;
        blendAlpha = 0;
        targetBlend = 0;
        return false;
      }
      const e1Len = Math.hypot(domain.e1[0], domain.e1[1]);
      const e2Len = Math.hypot(domain.e2[0], domain.e2[1]);
      const parentDyeDx = Math.max(e1Len, e2Len) / Math.max(64, parentDyeRes);
      const sameDomain = valid && domainKey === domain.key;
      const snapped = snapZoomWindow(camX, camY, wantSpan, SIM_RES, sameDomain ? span : 0);
      const childDyeDx = snapped.span / DYE_RES;
      const gain = parentDyeDx / Math.max(1e-7, childDyeDx);
      const wantEnter = !forceFadeOut && gain >= 1.12;
      const wantStay = !forceFadeOut && (gain >= 0.88 || (zoom > 1.05 && gain >= 0.82) || (stateAge < MIN_DWELL_S && gain >= 0.72));
      const strongOverride = !forceFadeOut && gain >= 1.45;
      let wantActive;
      if (sameDomain && active) {
        if (targetBlend > 0.001) wantActive = wantStay;
        else wantActive = wantEnter && (stateAge >= MIN_DWELL_S || strongOverride);
      } else {
        wantActive = wantEnter && (domainKey !== domain.key || stateAge >= MIN_DWELL_S || strongOverride);
      }

      if (!wantActive) {
        if (targetBlend > 0.001) stateAge = 0;
        targetBlend = 0;
        if (sameDomain && active) {
          advanceBlend(dt);
          if (blendAlpha < 0.005) {
            active = false;
            blendAlpha = 0;
            stateAge = 0;
            return false;
          }
          return true;
        }
        active = false;
        blendAlpha = 0;
        return false;
      }

      const nextBlend = Math.max(0.25, Math.min(1, (gain - 0.96) / 0.64));
      const wasValid = valid;
      const wasActive = sameDomain && active;
      const prevSpanVal = span;
      const prevOriginX = originX;
      const prevOriginY = originY;
      const octaveChanged = sameDomain && Math.abs(snapped.span - prevSpanVal) > 1e-7;
      const needReinit = !sameDomain || octaveChanged;
      let shiftSimX = 0;
      let shiftSimY = 0;
      if (!needReinit) {
        shiftSimX = Math.round((snapped.originX - originX) / snapped.simDx);
        shiftSimY = Math.round((snapped.originY - originY) / snapped.simDx);
      }
      const fullShift = needReinit || Math.abs(shiftSimX) >= SIM_RES || Math.abs(shiftSimY) >= SIM_RES;

      if (!sameDomain) {
        loadDomainSyms(domain);
        blendAlpha = 0;
        detailTimer = 0;
        stateAge = 0;
      } else {
        if (!wasActive || targetBlend <= 0.001) stateAge = 0;
        if (octaveChanged) {
          detailTimer = Math.min(detailTimer, DETAIL_TAU * 0.25);
        }
      }
      targetBlend = nextBlend;
      advanceBlend(dt);

      domainKey = domain.key;
      originX = snapped.originX;
      originY = snapped.originY;
      span = snapped.span;
      active = true;

      if (!sameDomain) {
        pendingTransition = { kind: 'init', prevSpan: wasValid ? prevSpanVal : 0, newSpan: span, abrupt: false };
      } else if (octaveChanged) {
        pendingTransition = { kind: 'octave', prevSpan: prevSpanVal, newSpan: span, abrupt: false };
      }

      const prevChild = octaveChanged ? { originX: prevOriginX, originY: prevOriginY, span: prevSpanVal } : null;

      if (fullShift || shiftSimX !== 0 || shiftSimY !== 0) {
        gl.disable(gl.SCISSOR_TEST);
        gl.disable(gl.BLEND);
        gl.disable(gl.DEPTH_TEST);
        gl.disable(gl.CULL_FACE);
        gl.bindVertexArray(emptyVao);
        runShiftInit(vel, parentVelTex, SIM_RES, shiftSimX, shiftSimY, fullShift, true, parentDyeRes, simTime, prevChild, octaveChanged);
        runShiftInit(dye, parentDyeTex, DYE_RES, shiftSimX * DYE_PER_SIM, shiftSimY * DYE_PER_SIM, fullShift, false, parentDyeRes, simTime, prevChild, octaveChanged);
        if (fullShift) {
          clearFbo(pressure.read.fbo, SIM_RES);
          clearFbo(pressure.write.fbo, SIM_RES);
        }
        needsStepAfterShift = true;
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
      viscosity = undefined,
      parentVelTex,
      parentDyeTex,
      parentDyeRes = 1024,
      dyeAdvect = 'maccormack',
      pressureIters = undefined,
    }) {
      if (!ready || !active || !valid || !(span > 0)) return false;
      needsStepAfterShift = false;
      if (Number.isFinite(viscosity)) curViscosity = Math.max(0, Math.min(1, viscosity));
      curBaseVelFade = velFade;
      curBaseCurl = curlStrength;
      const vt = resolveViscosityTuning({
        velFade,
        curl: curlStrength,
        viscosity: curViscosity,
        simRes: SIM_RES,
      });
      advanceBlend(dt);
      if (targetBlend <= 0 && blendAlpha < 0.005) {
        blendAlpha = 0;
        active = false;
        return false;
      }
      gl.bindVertexArray(emptyVao);
      const iters = Number.isFinite(pressureIters) && pressureIters >= 1
        ? Math.min(PRESSURE_ITERS, Math.round(pressureIters))
        : PRESSURE_ITERS;
      const invSim = 1 / SIM_RES;
      const invDye = 1 / DYE_RES;
      const invSpan = 1 / span;
      const velDissip = Math.pow(vt.velFade, dt * 60.0);
      const dyeDissip = Math.pow(dyeFade, dt * 60.0);
      const curlScale = smoothCurlScale();
      const lockFrac = lockFactorNow();
      const velLock = Math.min(0.85, (3.4 + 14.0 * lockFrac) * dt);
      const anchorRate = anchorRateNow(), parentCrisp = parentCrispNow();
      const dyeLock = Math.min(0.78, (anchorRate + 12.0 * lockFrac) * dt);
      const setAnchor = (u) => {
        if (u.uAnchorRate !== undefined && u.uAnchorRate !== null) gl.uniform1f(u.uAnchorRate, anchorRate);
        if (u.uParentCrisp !== undefined && u.uParentCrisp !== null) gl.uniform1f(u.uParentCrisp, parentCrisp);
      };

      if (!multiscale) {
        // (one scale: the flow here is the parent's, read afresh; nothing of this grid's own is added to it)
        runShiftInit(vel, parentVelTex, SIM_RES, 0, 0, true, true, parentDyeRes, simTime, null, true);
      } else {
      // 1. Curl on child velocity grid
      gl.useProgram(curlP.prog);
      gl.uniform1i(curlP.u.uVelocity, vel.read.attach(0));
      gl.uniform2f(curlP.u.uTexelSize, invSim, invSim);
      blit(curlFbo.fbo, SIM_RES);

      // 2. Vorticity confinement + unified viscous smoothing + optional cascade + parent vel anchoring
      const effCurl = vt.curl * curlScale;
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
      gl.uniform1f(vorticityP.u.uCascadeAmp, vt.cascadeScale * curlScale);
      if (vorticityP.u.uVelSmooth !== undefined && vorticityP.u.uVelSmooth !== null) {
        gl.uniform1f(vorticityP.u.uVelSmooth, vt.velSmooth);
      }
      if (vorticityP.u.uVelLock !== undefined && vorticityP.u.uVelLock !== null) {
        gl.uniform1f(vorticityP.u.uVelLock, velLock);
      }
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
      setUniform2i(pressureP.u.uSize, SIM_RES, SIM_RES);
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
      }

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
        gl.uniform1i(advectDyeP.u.uDomainType, cachedDomainType);
        gl.uniform2f(advectDyeP.u.uRosette, cachedRosette[0], cachedRosette[1]);
        if (advectDyeP.u.uDyeLock !== undefined && advectDyeP.u.uDyeLock !== null) gl.uniform1f(advectDyeP.u.uDyeLock, dyeLock);
        setAnchor(advectDyeP.u);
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
        gl.uniform1i(advectDyeP.u.uDomainType, cachedDomainType);
        gl.uniform2f(advectDyeP.u.uRosette, cachedRosette[0], cachedRosette[1]);
        blit(dyeTmpFbo.fbo, DYE_RES);

        gl.useProgram(macCormackDyeP.prog);
        gl.uniform1i(macCormackDyeP.u.uVelocity, vel.read.attach(0));
        gl.uniform1i(macCormackDyeP.u.uDye, dye.read.attach(1));
        gl.uniform1i(macCormackDyeP.u.uDyeHat, dyeTmpFbo.attach(2));
        gl.uniform1i(macCormackDyeP.u.uParentDye, parentDyeTex.attach(3));
        gl.uniform2f(macCormackDyeP.u.uTexelSize, invDye, invDye);
        setUniform2i(macCormackDyeP.u.uSize, DYE_RES, DYE_RES);
        gl.uniform1f(macCormackDyeP.u.uDt, dt);
        gl.uniform1f(macCormackDyeP.u.uInvSpan, invSpan);
        gl.uniform1f(macCormackDyeP.u.uDissip, dyeDissip);
        gl.uniform2f(macCormackDyeP.u.uOrigin, originX, originY);
        gl.uniform1f(macCormackDyeP.u.uSpan, span);
        gl.uniform4f(macCormackDyeP.u.uInv, cachedInv[0], cachedInv[1], cachedInv[2], cachedInv[3]);
        gl.uniform1f(macCormackDyeP.u.uParentRes, parentDyeRes);
        gl.uniform1i(macCormackDyeP.u.uDomainType, cachedDomainType);
        gl.uniform2f(macCormackDyeP.u.uRosette, cachedRosette[0], cachedRosette[1]);
        if (macCormackDyeP.u.uDyeLock !== undefined && macCormackDyeP.u.uDyeLock !== null) gl.uniform1f(macCormackDyeP.u.uDyeLock, dyeLock);
        setAnchor(macCormackDyeP.u);
        blit(dye.write.fbo, DYE_RES);
        dye.swap();
      }
      return true;
    },

    dispose() {
      cleanupCorePending();
      if (pendingSplatBatch) {
        for (const item of pendingSplatBatch) {
          gl.deleteShader(item.vs);
          gl.deleteShader(item.fs);
          gl.deleteProgram(item.prog);
        }
        pendingSplatBatch = null;
      }
      for (const p of allPrograms) gl.deleteProgram(p.prog);
      allPrograms = [];
      if (splatVelP) { gl.deleteProgram(splatVelP.prog); splatVelP = null; }
      if (splatDyeP) { gl.deleteProgram(splatDyeP.prog); splatDyeP = null; }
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
      blendAlpha = 0;
      targetBlend = 0;
      lastFbo = null;
      pendingTransition = null;
    },
  };
}
