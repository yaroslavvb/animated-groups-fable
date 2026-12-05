/**
 * WebGL2 (#version 300 es) GLSL shaders for the multi-scale turbulence solver
 * and Pavel-style HDR shading, bloom, sunrays, and dithered display pass.
 */

export const QUAD_VS = `#version 300 es
precision highp float;
out vec2 vUv;
void main() {
  vec2 p = vec2((gl_VertexID & 1) << 2, (gl_VertexID & 2) << 1) - 1.0;
  vUv = p * 0.5 + 0.5;
  gl_Position = vec4(p, 0.0, 1.0);
}
`;

const GLSL_BICUBIC_CLAMPED = `
vec4 catmullRomWeights(float t) {
  float t2 = t * t;
  float t3 = t2 * t;
  return vec4(
    -0.5 * t + t2 - 0.5 * t3,
    1.0 - 2.5 * t2 + 1.5 * t3,
    0.5 * t + 2.0 * t2 - 1.5 * t3,
    -0.5 * t2 + 0.5 * t3
  );
}

vec4 sampleBicubicClamped(sampler2D tex, vec2 uv) {
  ivec2 iSize = textureSize(tex, 0);
  vec2 fSize = vec2(iSize);
  vec2 p = clamp(uv, 0.0, 1.0) * fSize - 0.5;
  vec2 i = floor(p);
  vec2 f = p - i;
  ivec2 base = ivec2(i);
  ivec2 maxIdx = iSize - 1;

  vec4 wx = catmullRomWeights(f.x);
  vec4 wy = catmullRomWeights(f.y);

  ivec2 ix = clamp(ivec2(base.x) + ivec2(-1, 0), ivec2(0), maxIdx.xx);
  ivec2 ix2 = clamp(ivec2(base.x) + ivec2(1, 2), ivec2(0), maxIdx.xx);
  int x0 = ix.x;
  int x1 = ix.y;
  int x2 = ix2.x;
  int x3 = ix2.y;

  vec4 sum = vec4(0.0);
  vec4 cMin = vec4(1e20);
  vec4 cMax = vec4(-1e20);

  for (int dy = -1; dy <= 2; dy++) {
    int y = clamp(base.y + dy, 0, maxIdx.y);
    float wRow = dy == -1 ? wy.x : (dy == 0 ? wy.y : (dy == 1 ? wy.z : wy.w));
    vec4 s0 = texelFetch(tex, ivec2(x0, y), 0);
    vec4 s1 = texelFetch(tex, ivec2(x1, y), 0);
    vec4 s2 = texelFetch(tex, ivec2(x2, y), 0);
    vec4 s3 = texelFetch(tex, ivec2(x3, y), 0);
    if (dy == 0 || dy == 1) {
      cMin = min(cMin, min(s1, s2));
      cMax = max(cMax, max(s1, s2));
    }
    sum += wRow * (wx.x * s0 + wx.y * s1 + wx.z * s2 + wx.w * s3);
  }
  return clamp(sum, cMin, cMax);
}
`;

// Periodic 2D gradient noise (periods 16, 32, 64 match 256-texel uNoiseOrigin * 0.125 wrapping)
// plus finite-difference curl of a 3-octave potential.
const GLSL_CURL_NOISE = `
vec2 hashGrad2(ivec2 p, int mask, float time) {
  uvec2 q = uvec2(p & mask);
  q = q * uvec2(1597334673u, 3812015801u);
  uint h = (q.x ^ q.y) * 2685821657u;
  h ^= h >> 15u;
  h *= 2246822519u;
  float angle = float(h & 65535u) * (6.28318530718 / 65536.0) + time * 0.35;
  return vec2(cos(angle), sin(angle));
}

float gradNoisePeriodic(vec2 p, int mask, float time) {
  vec2 i = floor(p);
  vec2 f = p - i;
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  ivec2 ip = ivec2(i);

  float n00 = dot(hashGrad2(ip + ivec2(0, 0), mask, time), f - vec2(0.0, 0.0));
  float n10 = dot(hashGrad2(ip + ivec2(1, 0), mask, time), f - vec2(1.0, 0.0));
  float n01 = dot(hashGrad2(ip + ivec2(0, 1), mask, time), f - vec2(0.0, 1.0));
  float n11 = dot(hashGrad2(ip + ivec2(1, 1), mask, time), f - vec2(1.0, 1.0));

  float nx0 = mix(n00, n10, u.x);
  float nx1 = mix(n01, n11, u.x);
  return mix(nx0, nx1, u.y);
}

float potential3Octave(vec2 p, float time) {
  float n1 = gradNoisePeriodic(p, 15, time);
  float n2 = gradNoisePeriodic(p * 2.0 + vec2(3.7, 7.1), 31, time * 1.35);
  float n3 = gradNoisePeriodic(p * 4.0 + vec2(11.3, 5.9), 63, time * 1.85);
  return n1 + 0.5 * n2 + 0.25 * n3;
}

vec2 curlNoise2(vec2 p, float time) {
  const float eps = 0.02;
  float py1 = potential3Octave(p + vec2(0.0, eps), time);
  float py0 = potential3Octave(p - vec2(0.0, eps), time);
  float px1 = potential3Octave(p + vec2(eps, 0.0), time);
  float px0 = potential3Octave(p - vec2(eps, 0.0), time);
  return vec2(py1 - py0, px0 - px1) / (2.0 * eps);
}
`;

export const COPY_FS = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 vUv;
uniform sampler2D uTexture;
out vec4 fragColor;
void main() {
  fragColor = texture(uTexture, vUv);
}
`;

export const SHIFT_AND_INIT_FS = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 vUv;
uniform sampler2D uSelf;
uniform sampler2D uParent;
uniform ivec2 uSize;
uniform ivec2 uShiftTexels;
uniform int uForceInit;
uniform int uHasParent;
uniform vec2 uParentOffset;
uniform vec2 uParentScale;
uniform int uIsVel;
uniform vec2 uSimSize;
uniform vec2 uNoiseOrigin;
uniform float uTime;
out vec4 fragColor;
${GLSL_BICUBIC_CLAMPED}
${GLSL_CURL_NOISE}
void main() {
  ivec2 dst = ivec2(gl_FragCoord.xy);
  ivec2 src = dst + uShiftTexels;
  if (uForceInit == 0 && src.x >= 0 && src.x < uSize.x && src.y >= 0 && src.y < uSize.y) {
    fragColor = texelFetch(uSelf, src, 0);
    return;
  }
  if (uHasParent == 0) {
    fragColor = vec4(0.0);
    return;
  }
  vec2 pUv = uParentOffset + uParentScale * vUv;
  vec4 val = sampleBicubicClamped(uParent, pUv);
  if (uIsVel == 1) {
    float spd = length(val.xy);
    if (spd > 1e-4) {
      vec2 nc = (vUv * uSimSize + uNoiseOrigin) * 0.0625;
      vec2 cn = curlNoise2(nc, uTime);
      val.xy += cn * (0.01 * spd);
    }
  } else {
    val = max(val, vec4(0.0));
  }
  fragColor = val;
}
`;

export const SPLAT_FS = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 vUv;
uniform sampler2D uTarget;
uniform int uCount;
uniform vec2 uPoints[8];
uniform float uRadii[8];
uniform vec4 uValues[8];
uniform float uAspect;
uniform int uIsVel;
uniform float uNozzleRipple;
uniform float uTime;
uniform vec2 uNoiseOrigin;
uniform vec2 uSimSize;
out vec4 fragColor;
${GLSL_CURL_NOISE}
void main() {
  vec4 acc = texture(uTarget, vUv);
  vec2 cn = vec2(0.0);
  bool needNoise = (uIsVel == 1 && uNozzleRipple > 0.0 && uCount > 0);
  if (needNoise) {
    cn = curlNoise2((vUv * uSimSize + uNoiseOrigin) * 0.0625, uTime);
  }
  for (int i = 0; i < 8; i++) {
    if (i >= uCount) break;
    vec2 p = vUv - uPoints[i];
    p.x *= uAspect;
    float r2 = max(uRadii[i], 1e-8);
    float g = exp(-dot(p, p) / r2);
    vec4 v = uValues[i];
    if (needNoise) {
      float rim = g * (1.0 - g) * 4.0;
      v.xy += cn * (length(v.xy) * uNozzleRipple * rim);
    }
    acc += g * v;
  }
  fragColor = acc;
}
`;

export const CURL_FS = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 vUv;
uniform sampler2D uVelocity;
uniform vec2 uTexelSize;
out vec4 fragColor;
void main() {
  float L = texture(uVelocity, vUv - vec2(uTexelSize.x, 0.0)).y;
  float R = texture(uVelocity, vUv + vec2(uTexelSize.x, 0.0)).y;
  float T = texture(uVelocity, vUv + vec2(0.0, uTexelSize.y)).x;
  float B = texture(uVelocity, vUv - vec2(0.0, uTexelSize.y)).x;
  float curl = 0.5 * (R - L - T + B);
  fragColor = vec4(curl, 0.0, 0.0, 1.0);
}
`;

export const VORTICITY_CASCADE_FS = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 vUv;
uniform sampler2D uVelocity;
uniform sampler2D uCurl;
uniform sampler2D uDye;
uniform sampler2D uParentVel;
uniform vec2 uTexelSize;
uniform vec2 uDyeTexelSize;
uniform vec2 uSimSize;
uniform float uCurlStrength;
uniform float uDtEddy;
uniform float uCascadeFreq;
uniform float uCascadeAmp;
uniform vec2 uNoiseOrigin;
uniform float uTime;
uniform int uIsChild;
uniform vec2 uParentOffset;
uniform vec2 uParentScale;
uniform float uVelDamp;
uniform float uMaxVel;
out vec4 fragColor;
${GLSL_CURL_NOISE}
void main() {
  vec2 vel = texture(uVelocity, vUv).xy;

  // Pavel vorticity confinement (using standard 2D curl = 0.5*(R.y - L.y - T.x + B.x))
  float cL = texture(uCurl, vUv - vec2(uTexelSize.x, 0.0)).x;
  float cR = texture(uCurl, vUv + vec2(uTexelSize.x, 0.0)).x;
  float cB = texture(uCurl, vUv - vec2(0.0, uTexelSize.y)).x;
  float cT = texture(uCurl, vUv + vec2(0.0, uTexelSize.y)).x;
  float cC = texture(uCurl, vUv).x;

  vec2 gradMag = 0.5 * vec2(abs(cR) - abs(cL), abs(cT) - abs(cB));
  vec2 N = gradMag / (length(gradMag) + 1e-4);
  vec2 confForce = vec2(N.y, -N.x) * (uCurlStrength * cC);
  vec2 confDelta = confForce * uDtEddy;
  float maxStep = max(0.5, uMaxVel * 0.25);
  float confLen = length(confDelta);
  if (confLen > maxStep) confDelta *= maxStep / confLen;

  // Shear + dye-gradient-triggered world-locked 2D curl-noise cascade
  vec2 vL = texture(uVelocity, vUv - vec2(uTexelSize.x, 0.0)).xy;
  vec2 vR = texture(uVelocity, vUv + vec2(uTexelSize.x, 0.0)).xy;
  vec2 vB = texture(uVelocity, vUv - vec2(0.0, uTexelSize.y)).xy;
  vec2 vT = texture(uVelocity, vUv + vec2(0.0, uTexelSize.y)).xy;
  float shear = 0.5 * (length(vR - vL) + length(vT - vB));

  vec3 dL = texture(uDye, vUv - vec2(uDyeTexelSize.x, 0.0)).rgb;
  vec3 dR = texture(uDye, vUv + vec2(uDyeTexelSize.x, 0.0)).rgb;
  vec3 dB = texture(uDye, vUv - vec2(0.0, uDyeTexelSize.y)).rgb;
  vec3 dT = texture(uDye, vUv + vec2(0.0, uDyeTexelSize.y)).rgb;
  float dyeGrad = 0.5 * (length(dR - dL) + length(dT - dB));

  float gradActivity = smoothstep(0.015, 0.35, shear * 1.6 + dyeGrad * 0.85);
  float childActivity = 0.0;
  if (uIsChild == 1) {
    float dyeLum = length(texture(uDye, vUv).rgb);
    childActivity = 0.85 * smoothstep(0.008, 0.09, dyeLum);
  }
  float activity = max(gradActivity, childActivity);
  vec2 cascadeDelta = vec2(0.0);
  if (activity > 0.0 && uCascadeAmp > 0.0) {
    vec2 nc = (vUv * uSimSize + uNoiseOrigin) * uCascadeFreq;
    vec2 cn = curlNoise2(nc, uTime);
    cascadeDelta = cn * (activity * uCascadeAmp * uDtEddy);
    float cLen = length(cascadeDelta);
    if (cLen > maxStep) cascadeDelta *= maxStep / cLen;
  }

  vel += confDelta + cascadeDelta;

  if (uIsChild == 1) {
    vec2 r = 5.0 * uTexelSize;
    vec2 velSmooth = 0.2 * (
      vel +
      texture(uVelocity, clamp(vUv + vec2(r.x, 0.0), 0.0, 1.0)).xy +
      texture(uVelocity, clamp(vUv - vec2(r.x, 0.0), 0.0, 1.0)).xy +
      texture(uVelocity, clamp(vUv + vec2(0.0, r.y), 0.0, 1.0)).xy +
      texture(uVelocity, clamp(vUv - vec2(0.0, r.y), 0.0, 1.0)).xy
    );
    vec2 parentVel = texture(uParentVel, uParentOffset + uParentScale * vUv).xy;
    vec2 targetLow = mix(velSmooth, parentVel, clamp(3.2 * uDtEddy, 0.0, 0.35));
    vel = targetLow + (vel - velSmooth) / (1.0 + uVelDamp * uDtEddy);
    float edgeDist = min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y));
    float wEdge = 1.0 - smoothstep(0.0, 0.08, edgeDist);
    vel = mix(vel, parentVel, wEdge * 0.65);
  } else if (uVelDamp > 0.0) {
    vel /= (1.0 + uVelDamp * uDtEddy);
  }

  vel = clamp(vel, vec2(-uMaxVel), vec2(uMaxVel));
  fragColor = vec4(vel, 0.0, 1.0);
}
`;

export const DIVERGENCE_FS = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 vUv;
uniform sampler2D uVelocity;
uniform vec2 uTexelSize;
uniform int uIsChild;
out vec4 fragColor;
void main() {
  float L = texture(uVelocity, vUv - vec2(uTexelSize.x, 0.0)).x;
  float R = texture(uVelocity, vUv + vec2(uTexelSize.x, 0.0)).x;
  float T = texture(uVelocity, vUv + vec2(0.0, uTexelSize.y)).y;
  float B = texture(uVelocity, vUv - vec2(0.0, uTexelSize.y)).y;
  if (uIsChild == 0) {
    vec2 C = texture(uVelocity, vUv).xy;
    if (vUv.x - uTexelSize.x < 0.0) L = -C.x;
    if (vUv.x + uTexelSize.x > 1.0) R = -C.x;
    if (vUv.y - uTexelSize.y < 0.0) B = -C.y;
    if (vUv.y + uTexelSize.y > 1.0) T = -C.y;
  }
  float div = 0.5 * (R - L + T - B);
  fragColor = vec4(div, 0.0, 0.0, 1.0);
}
`;

export const CLEAR_FS = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 vUv;
uniform sampler2D uTexture;
uniform float uValue;
out vec4 fragColor;
void main() {
  fragColor = uValue * texture(uTexture, vUv);
}
`;

export const PRESSURE_FS = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 vUv;
uniform sampler2D uPressure;
uniform sampler2D uDivergence;
uniform vec2 uTexelSize;
uniform ivec2 uSize;
uniform int uIsChild;
out vec4 fragColor;
void main() {
  if (uIsChild == 1) {
    ivec2 px = ivec2(gl_FragCoord.xy);
    if (px.x <= 0 || px.y <= 0 || px.x >= uSize.x - 1 || px.y >= uSize.y - 1) {
      fragColor = vec4(0.0);
      return;
    }
  }
  float L = texture(uPressure, vUv - vec2(uTexelSize.x, 0.0)).x;
  float R = texture(uPressure, vUv + vec2(uTexelSize.x, 0.0)).x;
  float B = texture(uPressure, vUv - vec2(0.0, uTexelSize.y)).x;
  float T = texture(uPressure, vUv + vec2(0.0, uTexelSize.y)).x;
  float div = texture(uDivergence, vUv).x;
  float pressure = (L + R + B + T - div) * 0.25;
  fragColor = vec4(pressure, 0.0, 0.0, 1.0);
}
`;

export const GRADIENT_SUBTRACT_FS = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 vUv;
uniform sampler2D uPressure;
uniform sampler2D uVelocity;
uniform vec2 uTexelSize;
out vec4 fragColor;
void main() {
  float L = texture(uPressure, vUv - vec2(uTexelSize.x, 0.0)).x;
  float R = texture(uPressure, vUv + vec2(uTexelSize.x, 0.0)).x;
  float B = texture(uPressure, vUv - vec2(0.0, uTexelSize.y)).x;
  float T = texture(uPressure, vUv + vec2(0.0, uTexelSize.y)).x;
  vec2 vel = texture(uVelocity, vUv).xy;
  vel -= 0.5 * vec2(R - L, T - B);
  fragColor = vec4(vel, 0.0, 1.0);
}
`;

const GLSL_DYE_ANCHOR_SHARPEN = `
vec4 applyChildDyeAnchorAndSharpen(
  vec4 val,
  vec2 vUv,
  vec2 smoothUv,
  sampler2D fieldTex,
  sampler2D parentTex,
  vec2 pUv,
  vec2 texelSize,
  float dtEddy,
  float detailWeight,
  vec2 simSize,
  vec2 noiseOrigin,
  float time
) {
  vec2 r = 28.0 * texelSize;
  vec3 dyeSmooth = 0.2 * (
    texture(fieldTex, clamp(smoothUv, 0.0, 1.0)).rgb +
    texture(fieldTex, clamp(smoothUv + vec2(r.x, 0.0), 0.0, 1.0)).rgb +
    texture(fieldTex, clamp(smoothUv - vec2(r.x, 0.0), 0.0, 1.0)).rgb +
    texture(fieldTex, clamp(smoothUv + vec2(0.0, r.y), 0.0, 1.0)).rgb +
    texture(fieldTex, clamp(smoothUv - vec2(0.0, r.y), 0.0, 1.0)).rgb
  );
  vec3 parentDye = max(sampleBicubicClamped(parentTex, pUv).rgb, vec3(0.0));

  bool insideAnchor = all(greaterThanEqual(vUv, vec2(0.04))) && all(lessThanEqual(vUv, vec2(0.96)));
  if (insideAnchor) {
    val.rgb += (parentDye - dyeSmooth) * clamp(0.9 * dtEddy, 0.0, 0.12);
    val.rgb = max(val.rgb, vec3(0.0));
  }

  float pLen = length(parentDye);
  if (detailWeight > 0.001 && pLen > 0.008) {
    float mask = smoothstep(0.008, 0.07, pLen);
    vec2 nc = (vUv * simSize + noiseOrigin) * 0.125;
    vec2 w = curlNoise2(nc * 0.5, time);
    float f = sin(potential3Octave(nc + w * 0.65, time) * 4.5);
    vec3 hiPass = val.rgb - dyeSmooth;
    float modFactor = clamp(1.0 + f * (2.6 * detailWeight * dtEddy) * mask, 0.55, 1.65);
    val.rgb = val.rgb * modFactor + hiPass * (1.85 * detailWeight * dtEddy * mask);
    vec3 cap = max(parentDye * 2.8 + vec3(0.12), vec3(1.5));
    val.rgb = clamp(val.rgb, vec3(0.0), cap);
  }
  return val;
}
`;

export const ADVECTION_SL_FS = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 vUv;
uniform sampler2D uVelocity;
uniform sampler2D uSource;
uniform sampler2D uParent;
uniform float uDt;
uniform float uDtEddy;
uniform float uDetailWeight;
uniform vec2 uInvDomainSize;
uniform vec2 uDyeTexelSize;
uniform float uDissipation;
uniform int uIsChild;
uniform int uIsDye;
uniform int uSharpen;
uniform vec2 uParentOffset;
uniform vec2 uParentScale;
uniform vec2 uSimSize;
uniform vec2 uNoiseOrigin;
uniform float uTime;
out vec4 fragColor;
${GLSL_BICUBIC_CLAMPED}
${GLSL_CURL_NOISE}
${GLSL_DYE_ANCHOR_SHARPEN}
void main() {
  vec2 vel = texture(uVelocity, vUv).xy;
  vec2 uvBack = vUv - uDt * vel * uInvDomainSize;
  vec4 result = texture(uSource, clamp(uvBack, 0.0, 1.0));
  if (uIsChild == 1) {
    float minC = min(uvBack.x, uvBack.y);
    float maxC = max(uvBack.x, uvBack.y);
    float outW = max(1.0 - smoothstep(0.0, 0.025, minC), smoothstep(0.975, 1.0, maxC));
    if (outW > 0.0) {
      vec4 pVal = sampleBicubicClamped(uParent, uParentOffset + uParentScale * uvBack);
      result = mix(result, pVal, outW);
    }
  }
  result /= (1.0 + uDissipation * uDt);
  if (uIsDye == 1) {
    result = max(result, vec4(0.0));
    if (uIsChild == 1 && uSharpen == 1) {
      vec2 pUv = uParentOffset + uParentScale * vUv;
      result = applyChildDyeAnchorAndSharpen(
        result, vUv, uvBack, uSource, uParent, pUv,
        uDyeTexelSize, uDtEddy, uDetailWeight, uSimSize, uNoiseOrigin, uTime
      );
    }
  }
  fragColor = result;
}
`;

export const MACCORMACK_FS = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 vUv;
uniform sampler2D uVelocity;
uniform sampler2D uSource;
uniform sampler2D uPhiHat;
uniform sampler2D uPhiBack;
uniform sampler2D uParent;
uniform float uDt;
uniform float uDtEddy;
uniform float uDetailWeight;
uniform vec2 uInvDomainSize;
uniform vec2 uDyeTexelSize;
uniform float uDissipation;
uniform int uIsChild;
uniform int uIsDye;
uniform vec2 uParentOffset;
uniform vec2 uParentScale;
uniform vec2 uSimSize;
uniform vec2 uNoiseOrigin;
uniform float uTime;
out vec4 fragColor;
${GLSL_BICUBIC_CLAMPED}
${GLSL_CURL_NOISE}
${GLSL_DYE_ANCHOR_SHARPEN}
void main() {
  vec2 vel = texture(uVelocity, vUv).xy;
  vec2 uvBack = vUv - uDt * vel * uInvDomainSize;
  vec4 phiHat = texture(uPhiHat, vUv);
  vec4 phi = phiHat;

  bool insideBack = all(greaterThanEqual(uvBack, vec2(0.03))) && all(lessThanEqual(uvBack, vec2(0.97)));
  bool insideDst = all(greaterThanEqual(vUv, vec2(0.03))) && all(lessThanEqual(vUv, vec2(0.97)));

  if (insideBack && insideDst) {
    ivec2 iSize = textureSize(uSource, 0);
    vec2 p = uvBack * vec2(iSize) - 0.5;
    ivec2 i0 = clamp(ivec2(floor(p)), ivec2(0), iSize - 1);
    ivec2 i1 = clamp(i0 + ivec2(1, 0), ivec2(0), iSize - 1);
    ivec2 i2 = clamp(i0 + ivec2(0, 1), ivec2(0), iSize - 1);
    ivec2 i3 = clamp(i0 + ivec2(1, 1), ivec2(0), iSize - 1);

    vec4 c0 = texelFetch(uSource, i0, 0);
    vec4 c1 = texelFetch(uSource, i1, 0);
    vec4 c2 = texelFetch(uSource, i2, 0);
    vec4 c3 = texelFetch(uSource, i3, 0);
    vec4 min4 = min(min(c0, c1), min(c2, c3));
    vec4 max4 = max(max(c0, c1), max(c2, c3));

    vec4 phiN = texture(uSource, vUv);
    vec4 phiBack = texture(uPhiBack, vUv);
    phi = clamp(phiHat + 0.5 * (phiN - phiBack), min4, max4);
  }

  phi /= (1.0 + uDissipation * uDt);
  if (uIsDye == 1) {
    phi = max(phi, vec4(0.0));
    if (uIsChild == 1) {
      vec2 pUv = uParentOffset + uParentScale * vUv;
      phi = applyChildDyeAnchorAndSharpen(
        phi, vUv, vUv, uPhiHat, uParent, pUv,
        uDyeTexelSize, uDtEddy, uDetailWeight, uSimSize, uNoiseOrigin, uTime
      );
    }
  }
  fragColor = phi;
}
`;

export const RESTRICT_FS = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 vUv;
uniform sampler2D uParent;
uniform sampler2D uChild;
uniform vec2 uParentToChildOffset;
uniform vec2 uParentToChildScale;
uniform vec2 uChildTexelSize;
uniform float uAlpha;
out vec4 fragColor;
void main() {
  vec4 parentVal = texture(uParent, vUv);
  vec2 cUv = uParentToChildOffset + uParentToChildScale * vUv;
  float r = length((cUv - 0.5) * 2.0);
  if (r >= 0.92) {
    fragColor = parentVal;
    return;
  }
  float mask = smoothstep(0.92, 0.30, r);
  vec2 d = 0.5 * uChildTexelSize;
  vec4 cAvg = 0.25 * (
    texture(uChild, cUv + vec2(-d.x, -d.y)) +
    texture(uChild, cUv + vec2( d.x, -d.y)) +
    texture(uChild, cUv + vec2(-d.x,  d.y)) +
    texture(uChild, cUv + vec2( d.x,  d.y))
  );
  fragColor = mix(parentVal, cAvg, clamp(uAlpha * mask, 0.0, 1.0));
}
`;

export const COMPOSITE_FS = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 vUv;
uniform sampler2D uLoTex;
uniform sampler2D uHiTex;
uniform vec2 uLoOffset;
uniform vec2 uLoScale;
uniform vec2 uHiOffset;
uniform vec2 uHiScale;
uniform float uBlend;
uniform int uHasHi;
out vec4 fragColor;
${GLSL_BICUBIC_CLAMPED}
void main() {
  vec2 uvLo = uLoOffset + uLoScale * vUv;
  vec3 col = sampleBicubicClamped(uLoTex, uvLo).rgb;
  if (uHasHi == 1 && uBlend > 0.001) {
    vec2 uvHi = uHiOffset + uHiScale * vUv;
    float inX = step(0.0, uvHi.x) * step(uvHi.x, 1.0);
    float inY = step(0.0, uvHi.y) * step(uvHi.y, 1.0);
    if (inX * inY > 0.5) {
      vec3 colHi = sampleBicubicClamped(uHiTex, uvHi).rgb;
      col = mix(col, colHi, uBlend);
    }
  }
  fragColor = vec4(max(col, vec3(0.0)), 1.0);
}
`;

export const BLOOM_PREFILTER_FS = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 vUv;
uniform sampler2D uTexture;
uniform vec3 uCurve;
uniform float uThreshold;
out vec4 fragColor;
void main() {
  vec3 c = texture(uTexture, vUv).rgb;
  float br = max(c.r, max(c.g, c.b));
  float rq = clamp(br - uCurve.x, 0.0, uCurve.y);
  rq = uCurve.z * rq * rq;
  c *= max(rq, br - uThreshold) / max(br, 0.0001);
  fragColor = vec4(max(c, vec3(0.0)), 0.0);
}
`;

export const BLOOM_BLUR_FS = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 vUv;
uniform sampler2D uTexture;
uniform vec2 uTexelSize;
out vec4 fragColor;
void main() {
  vec4 sum = vec4(0.0);
  sum += texture(uTexture, vUv - vec2(uTexelSize.x, 0.0));
  sum += texture(uTexture, vUv + vec2(uTexelSize.x, 0.0));
  sum += texture(uTexture, vUv - vec2(0.0, uTexelSize.y));
  sum += texture(uTexture, vUv + vec2(0.0, uTexelSize.y));
  sum *= 0.25;
  fragColor = sum;
}
`;

export const BLOOM_FINAL_FS = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 vUv;
uniform sampler2D uTexture;
uniform vec2 uTexelSize;
uniform float uIntensity;
out vec4 fragColor;
void main() {
  vec4 sum = vec4(0.0);
  sum += texture(uTexture, vUv - vec2(uTexelSize.x, 0.0));
  sum += texture(uTexture, vUv + vec2(uTexelSize.x, 0.0));
  sum += texture(uTexture, vUv - vec2(0.0, uTexelSize.y));
  sum += texture(uTexture, vUv + vec2(0.0, uTexelSize.y));
  sum *= 0.25;
  fragColor = sum * uIntensity;
}
`;

export const SUNRAYS_MASK_FS = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 vUv;
uniform sampler2D uTexture;
out vec4 fragColor;
void main() {
  vec4 c = texture(uTexture, vUv);
  float br = max(c.r, max(c.g, c.b));
  c.a = 1.0 - min(max(br * 20.0, 0.0), 0.8);
  fragColor = c;
}
`;

export const SUNRAYS_FS = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 vUv;
uniform sampler2D uTexture;
uniform float uWeight;
out vec4 fragColor;
#define ITERATIONS 16
void main() {
  float Density = 0.3;
  float Decay = 0.95;
  float Exposure = 0.7;

  vec2 coord = vUv;
  vec2 dir = vUv - 0.5;
  dir *= 1.0 / float(ITERATIONS) * Density;
  float illuminationDecay = 1.0;

  float color = texture(uTexture, vUv).a;
  float stepWeight = uWeight * 0.065;
  for (int i = 0; i < ITERATIONS; i++) {
    coord -= dir;
    float col = texture(uTexture, coord).a;
    color += col * illuminationDecay * stepWeight;
    illuminationDecay *= Decay;
  }
  fragColor = vec4(color * Exposure, 0.0, 0.0, 1.0);
}
`;

export const BLUR_1D_FS = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 vUv;
uniform sampler2D uTexture;
uniform vec2 uTexelSize;
out vec4 fragColor;
void main() {
  vec2 off = uTexelSize * 1.33333333;
  vec4 sum = texture(uTexture, vUv) * 0.29411764;
  sum += texture(uTexture, vUv + off) * 0.35294117;
  sum += texture(uTexture, vUv - off) * 0.35294117;
  fragColor = sum;
}
`;

export const FINAL_DISPLAY_FS = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 vUv;
uniform sampler2D uTexture;
uniform sampler2D uBloom;
uniform sampler2D uSunrays;
uniform vec2 uTexelSize;
uniform vec2 uScreenTexel;
uniform int uShading;
uniform int uBloomEnabled;
uniform int uSunraysEnabled;
uniform int uShowLevels;
uniform int uHasHi;
uniform vec2 uLoOffset;
uniform vec2 uLoScale;
uniform vec2 uHiOffset;
uniform vec2 uHiScale;
uniform int uNanCheck;
out vec4 fragColor;

vec3 linearToGamma(vec3 color) {
  vec3 c = max(color, vec3(0.0));
  return max(1.055 * pow(c, vec3(0.4166667)) - 0.055, vec3(0.0));
}

void main() {
  vec3 raw = texture(uTexture, vUv).rgb;
  bool bad = any(isnan(raw)) || any(isinf(raw));
  vec3 c = bad ? vec3(0.0) : max(raw, vec3(0.0));

  if (uShading == 1) {
    vec3 lc = texture(uTexture, vUv - vec2(uTexelSize.x, 0.0)).rgb;
    vec3 rc = texture(uTexture, vUv + vec2(uTexelSize.x, 0.0)).rgb;
    vec3 tc = texture(uTexture, vUv + vec2(0.0, uTexelSize.y)).rgb;
    vec3 bc = texture(uTexture, vUv - vec2(0.0, uTexelSize.y)).rgb;
    float dx = length(max(rc, vec3(0.0))) - length(max(lc, vec3(0.0)));
    float dy = length(max(tc, vec3(0.0))) - length(max(bc, vec3(0.0)));
    vec3 n = normalize(vec3(dx, dy, length(uTexelSize)));
    vec3 l = vec3(0.0, 0.0, 1.0);
    float diffuse = clamp(dot(n, l) + 0.7, 0.7, 1.0);
    c *= diffuse;
  }

  vec3 bloom = vec3(0.0);
  if (uBloomEnabled == 1) {
    bloom = max(texture(uBloom, vUv).rgb, vec3(0.0));
  }

  if (uSunraysEnabled == 1) {
    float sunrays = clamp(texture(uSunrays, vUv).r, 0.35, 1.15);
    c *= sunrays;
    bloom *= sunrays;
  }

  vec3 outCol = linearToGamma(c);
  if (uBloomEnabled == 1) {
    outCol += linearToGamma(bloom);
  }

  // Procedural Interleaved Gradient Noise dithering (zero external textures)
  float ign = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  float peak = max(outCol.r, max(outCol.g, outCol.b));
  outCol += ((ign - 0.5) / 255.0) * smoothstep(0.0, 0.015, peak);

  if (uShowLevels == 1) {
    vec2 uvLo = uLoOffset + uLoScale * vUv;
    if (uvLo.x >= 0.0 && uvLo.x <= 1.0 && uvLo.y >= 0.0 && uvLo.y <= 1.0) {
      vec2 dLo = min(uvLo, 1.0 - uvLo) / max(uLoScale * uScreenTexel, vec2(1e-6));
      float bLo = min(dLo.x, dLo.y);
      if (bLo < 1.75) {
        outCol = mix(outCol, vec3(0.25, 0.85, 1.0), 0.75 * (1.0 - smoothstep(0.5, 1.75, bLo)));
      }
    }
    if (uHasHi == 1) {
      vec2 uvHi = uHiOffset + uHiScale * vUv;
      if (uvHi.x >= 0.0 && uvHi.x <= 1.0 && uvHi.y >= 0.0 && uvHi.y <= 1.0) {
        vec2 dHi = min(uvHi, 1.0 - uvHi) / max(uHiScale * uScreenTexel, vec2(1e-6));
        float bHi = min(dHi.x, dHi.y);
        if (bHi < 1.75) {
          outCol = mix(outCol, vec3(1.0, 0.65, 0.25), 0.85 * (1.0 - smoothstep(0.5, 1.75, bHi)));
        }
      }
    }
  }

  float a = (uNanCheck == 1 && bad) ? 0.0 : 1.0;
  fragColor = vec4(clamp(outCol, 0.0, 1.0), a);
}
`;

export const SHARPNESS_SAMPLE_FS = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 vUv;
uniform sampler2D uTexture;
uniform vec2 uCropScale;
out vec4 fragColor;

void main() {
  vec2 uv = 0.5 + (vUv - 0.5) * uCropScale;
  ivec2 texSize = textureSize(uTexture, 0);
  ivec2 coord = clamp(ivec2(uv * vec2(texSize)), ivec2(0), texSize - 1);
  vec3 raw = texelFetch(uTexture, coord, 0).rgb;
  bool bad = any(isnan(raw)) || any(isinf(raw));
  vec3 c = bad ? vec3(0.0) : max(raw, vec3(0.0));
  vec3 outCol = max(1.055 * pow(c, vec3(0.4166667)) - 0.055, vec3(0.0));
  fragColor = vec4(clamp(outCol, 0.0, 1.0), bad ? 0.0 : 1.0);
}
`;

