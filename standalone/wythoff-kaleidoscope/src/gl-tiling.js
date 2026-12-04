// gl-tiling.js — WebGL2 fragment shader renderer for S^2, E^2, and H^2 Wythoff tilings.
//
// Features:
//   - Analytical pixel step (dFdx/dFdy on unfolded manifold coordinates) -> zero seam artifacts
//   - Greedy reflection folding loop (up to 128 reflections, periodic H^2 renormalization)
//   - Primal (non-snub & chiral snub), Dual (Catalan / Laves / Voronoi), and Both modes
//   - Fundamental triangle highlight, mirror web, crystallographic corner marks, draggable G handle
//   - S^2 Sphere + Stereographic, E^2 Plane, H^2 Poincare Disc + Klein Disc + Upper Half-Plane

const VS = `#version 300 es
in vec2 aPos;
void main() {
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

const FS = `#version 300 es
precision highp float;

out vec4 fragColor;

uniform vec2 uRes;
uniform int uGeom;      // 0 = S^2, 1 = E^2, 2 = H^2
uniform int uChart;     // S^2: 1=Sphere, 2=Stereo; E^2: 0=Plane; H^2: 0=Disc, 1=Klein, 2=UHP
uniform int uMode;      // 0 = Primal, 1 = Dual, 2 = Both
uniform int uSnub;      // 0 or 1
uniform int uMirrors;   // 0 or 1
uniform int uDark;      // 0 or 1

uniform float uZoom;
uniform vec2 uCamE;     // E^2 pan
uniform mat3 uCam3;     // S^2 rotation or H^2 boost (column-major)

uniform vec3 uN0, uN1, uN2;
uniform vec3 uV0, uV1, uV2;
uniform ivec3 uOrders;  // 999 for Infinity
uniform vec3 uG;
uniform bvec3 uActive;
uniform vec3 uF0, uF1, uF2;
uniform vec3 uT0, uT1, uT2;
uniform vec3 uU0, uU1, uU2;

// Snub data: 3 odd triangle segments + 6 even rotational neighbors + basis
uniform vec3 uA0, uA1, uA2;
uniform vec3 uSOU0, uSOU1, uSOU2;
uniform vec3 uSOTA0, uSOTA1, uSOTA2;
uniform vec3 uSOTB0, uSOTB1, uSOTB2;
uniform vec3 uEQ0, uEQ1, uEQ2, uEQ3, uEQ4, uEQ5;
uniform vec3 uET0, uET1, uET2, uET3, uET4, uET5;
uniform vec3 uEU0, uEU1, uEU2, uEU3, uEU4, uEU5;
uniform float uEAng[6];
uniform int uSecKind[6];
uniform vec3 uE1, uE2;

float hdot(vec3 a, vec3 b) {
  return a.x * b.x + a.y * b.y - a.z * b.z;
}

float geoDot(vec3 a, vec3 b) {
  if (uGeom == 0) return dot(a, b);
  if (uGeom == 2) return hdot(a, b);
  return a.x * b.x + a.y * b.y;
}

float wallDot(vec3 X, vec3 N) {
  if (uGeom == 0) return dot(X, N);
  if (uGeom == 2) return hdot(X, N);
  return X.x * N.x + X.y * N.y + N.z;
}

vec3 reflectPt(vec3 X, vec3 N) {
  float d = 2.0 * wallDot(X, N);
  if (uGeom == 1) return vec3(X.xy - d * N.xy, 1.0);
  return X - d * N;
}

float geoDist(vec3 a, vec3 b) {
  if (uGeom == 0) return acos(clamp(dot(a, b), -1.0, 1.0));
  if (uGeom == 2) return acosh(max(1.0, -hdot(a, b)));
  return length(a.xy - b.xy);
}

float lineAbsDist(vec3 X, vec3 N) {
  float d = wallDot(X, N);
  if (uGeom == 0) return abs(asin(clamp(d, -1.0, 1.0)));
  if (uGeom == 2) return abs(asinh(d));
  return abs(d);
}

float tangentProj(vec3 X, vec3 P, vec3 T) {
  if (uGeom == 1) return dot(X.xy - P.xy, T.xy);
  return geoDot(X, T);
}

float segDist(vec3 X, vec3 A, vec3 B, vec3 U, vec3 TA, vec3 TB) {
  if (tangentProj(X, A, TA) < 0.0) return geoDist(X, A);
  if (tangentProj(X, B, TB) < 0.0) return geoDist(X, B);
  return lineAbsDist(X, U);
}

float halfRaySegDist(vec3 X, vec3 G, vec3 F, vec3 T, vec3 U) {
  if (tangentProj(X, G, T) < 0.0) return geoDist(X, G);
  // Check F side via mirror or just distance to F if needed
  return lineAbsDist(X, U);
}

// Signed distance to polygon corner mark in tangent space around V
float cornerMarkDist(vec3 X, vec3 V, int order, float rMark) {
  if (order >= 500) {
    // Infinity cusp: small ring on ideal rim isn't meaningful in manifold metric
    return 1e5;
  }
  float d = geoDist(X, V);
  if (d > rMark * 2.2) return 1e5;
  if (order == 2) {
    // Lens (2-fold eye): oriented along bisector or local tangent
    return abs(d - rMark * 0.62);
  }
  // Regular n-gon around V
  vec3 diff;
  if (uGeom == 1) diff = vec3(X.xy - V.xy, 0.0);
  else {
    float kd = uGeom == 0 ? -dot(X, V) : hdot(X, V);
    diff = X + kd * V;
  }
  // Project onto fixed world frame near V
  vec3 up = abs(V.z) < 0.9 ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0);
  vec3 b1 = normalize(cross(up, V));
  vec3 b2 = cross(V, b1);
  if (uGeom == 1) { b1 = vec3(1.0, 0.0, 0.0); b2 = vec3(0.0, 1.0, 0.0); }
  float ang = atan(dot(diff, b2), dot(diff, b1));
  float sec = 6.28318530718 / float(order);
  float a = mod(ang + 0.5 * sec, sec) - 0.5 * sec;
  float rPoly = rMark * cos(0.5 * sec) / max(0.2, cos(a));
  return abs(d - rPoly);
}

vec3 faceColor(int kind, int parity) {
  if (uDark == 0) {
    vec3 c0 = vec3(0.14, 0.45, 0.69); // p-corner: deep slate blue
    vec3 c1 = vec3(0.84, 0.41, 0.14); // q-corner: terracotta amber
    vec3 c2 = vec3(0.13, 0.60, 0.46); // r-corner: viridian teal
    vec3 c3 = vec3(0.95, 0.87, 0.58); // snub triangle: warm cream-gold
    vec3 base = kind == 0 ? c0 : kind == 1 ? c1 : kind == 2 ? c2 : c3;
    return parity == 1 && kind != 3 ? mix(base, vec3(0.97, 0.96, 0.93), 0.14) : base;
  } else {
    vec3 c0 = vec3(0.22, 0.55, 0.80);
    vec3 c1 = vec3(0.88, 0.48, 0.22);
    vec3 c2 = vec3(0.20, 0.68, 0.54);
    vec3 c3 = vec3(0.74, 0.63, 0.30);
    vec3 base = kind == 0 ? c0 : kind == 1 ? c1 : kind == 2 ? c2 : c3;
    return parity == 1 && kind != 3 ? mix(base, vec3(0.10, 0.10, 0.13), 0.18) : base;
  }
}

vec3 dualFaceColor(int parity) {
  if (uDark == 0) {
    return parity == 1 ? vec3(0.93, 0.90, 0.84) : vec3(0.97, 0.95, 0.90);
  }
  return parity == 1 ? vec3(0.19, 0.20, 0.24) : vec3(0.24, 0.25, 0.30);
}

void main() {
  float minRes = min(uRes.x, uRes.y);
  vec2 p = (gl_FragCoord.xy - 0.5 * uRes) / (0.5 * minRes);

  vec3 bg = uDark == 1 ? vec3(0.075, 0.075, 0.090) : vec3(0.965, 0.962, 0.949);
  vec3 rimCol = uDark == 1 ? vec3(0.28, 0.30, 0.36) : vec3(0.72, 0.71, 0.67);
  vec3 inkCol = uDark == 1 ? vec3(0.92, 0.92, 0.95) : vec3(0.11, 0.11, 0.14);
  vec3 dualInk = uDark == 1 ? vec3(0.98, 0.56, 0.28) : vec3(0.74, 0.22, 0.08);
  vec3 mirrorCol = uDark == 1 ? vec3(0.95, 0.45, 0.35) : vec3(0.76, 0.18, 0.12);

  vec3 Xraw = vec3(0.0, 0.0, 1.0);
  vec3 X0 = vec3(0.0, 0.0, 1.0);
  float mask = 1.0;
  float rimAlpha = 0.0;
  float sphereShade = 1.0;
  float specShade = 0.0;
  bool valid = true;

  if (uGeom == 0 && uChart == 1) {
    // S^2 3D Sphere
    vec2 q = p / uZoom;
    float r2 = dot(q, q);
    float pxScreen = 2.0 / (uZoom * minRes);
    if (r2 >= 1.0) {
      float edgeDist = (sqrt(r2) - 1.0) / pxScreen;
      if (edgeDist > 1.5) { fragColor = vec4(bg, 1.0); return; }
      mask = clamp(1.0 - smoothstep(0.0, 1.2, edgeDist), 0.0, 1.0);
      q /= sqrt(r2) + 1e-6;
      r2 = 0.9999;
    } else {
      float edgeDist = (1.0 - sqrt(r2)) / pxScreen;
      if (edgeDist < 1.5) rimAlpha = 1.0 - smoothstep(0.0, 1.4, edgeDist);
    }
    vec3 sn = vec3(q.x, q.y, sqrt(max(1e-5, 1.0 - r2)));
    Xraw = sn;
    X0 = uCam3 * sn;
    vec3 lightDir = normalize(vec3(-0.45, 0.55, 0.72));
    vec3 halfVec = normalize(lightDir + vec3(0.0, 0.0, 1.0));
    float diff = max(0.0, dot(sn, lightDir));
    sphereShade = 0.58 + 0.46 * diff;
    specShade = pow(max(0.0, dot(sn, halfVec)), 36.0) * 0.18;
  } else if (uGeom == 0 && uChart == 2) {
    // S^2 Stereographic projection
    vec2 q = p / uZoom;
    float r2 = dot(q, q);
    vec3 sn = vec3(2.0 * q / (1.0 + r2), (1.0 - r2) / (1.0 + r2));
    Xraw = sn;
    X0 = uCam3 * sn;
  } else if (uGeom == 1) {
    // E^2 Plane
    vec2 xy = uCamE + p / uZoom;
    Xraw = vec3(xy, 1.0);
    X0 = Xraw;
  } else if (uGeom == 2) {
    // H^2 Disc, Klein, or Upper Half-Plane
    float pxDisc = 2.0 / (0.94 * minRes);
    vec2 w = vec2(0.0);
    if (uChart == 0) {
      w = p / 0.94;
      float r = length(w);
      float ed = abs(r - 1.0) / pxDisc;
      if (ed < 1.5) rimAlpha = 1.0 - smoothstep(0.0, 1.4, ed);
      if (r >= 0.9995) {
        fragColor = vec4(mix(bg, rimCol, rimAlpha), 1.0);
        return;
      }
      float r2 = r * r;
      Xraw = vec3(2.0 * w, 1.0 + r2) / (1.0 - r2);
    } else if (uChart == 1) {
      vec2 k = p / 0.94;
      float r = length(k);
      float ed = abs(r - 1.0) / pxDisc;
      if (ed < 1.5) rimAlpha = 1.0 - smoothstep(0.0, 1.4, ed);
      if (r >= 0.9995) {
        fragColor = vec4(mix(bg, rimCol, rimAlpha), 1.0);
        return;
      }
      Xraw = vec3(k, 1.0) / sqrt(1.0 - r * r);
    } else {
      // Upper Half-Plane: z = (p.x/0.94, p.y/0.94 + 1.0)
      vec2 z = vec2(p.x / (0.94 * uZoom), p.y / (0.94 * uZoom) + 1.0);
      float pyDist = abs(z.y) / (pxDisc / uZoom);
      if (pyDist < 1.5) rimAlpha = 1.0 - smoothstep(0.0, 1.4, pyDist);
      if (z.y <= 1e-4) {
        fragColor = vec4(mix(bg, rimCol, rimAlpha), 1.0);
        return;
      }
      // Cayley transform w = (z - i) / (z + i)
      vec2 a = vec2(z.x, z.y - 1.0);
      vec2 b = vec2(z.x, z.y + 1.0);
      float bb = dot(b, b);
      w = vec2(dot(a, b), a.y * b.x - a.x * b.y) / bb;
      float r2 = dot(w, w);
      if (r2 >= 0.9992) {
        fragColor = vec4(mix(bg, rimCol, rimAlpha), 1.0);
        return;
      }
      Xraw = vec3(2.0 * w, 1.0 + r2) / (1.0 - r2);
    }
    X0 = uCam3 * Xraw;
  }

  // Analytical isotropic pixel size in manifold coordinates BEFORE folding
  vec3 dx = dFdx(Xraw);
  vec3 dy = dFdy(Xraw);
  float pxWorld = 0.004;
  if (uGeom == 0) {
    pxWorld = 0.7071 * sqrt(max(1e-12, dot(dx, dx) + dot(dy, dy)));
    pxWorld = min(pxWorld, 0.25);
  } else if (uGeom == 1) {
    pxWorld = 2.0 / (uZoom * minRes);
  } else {
    pxWorld = 0.7071 * sqrt(max(1e-12, hdot(dx, dx) + hdot(dy, dy)));
    pxWorld = min(pxWorld, 0.35);
  }

  // Greedy reflection fold into fundamental triangle
  vec3 X = X0;
  int flips = 0;
  bool folded = false;
  for (int iter = 0; iter < 128; iter++) {
    float d0 = wallDot(X, uN0);
    float d1 = wallDot(X, uN1);
    float d2 = wallDot(X, uN2);
    float m = min(d0, min(d1, d2));
    if (m >= -1e-6) { folded = true; break; }
    if (d0 <= d1 && d0 <= d2)      X = reflectPt(X, uN0);
    else if (d1 <= d2)             X = reflectPt(X, uN1);
    else                           X = reflectPt(X, uN2);
    flips++;
    if (uGeom == 2 && (flips & 15) == 0) {
      float n2 = -hdot(X, X);
      if (n2 > 1e-6) X *= inversesqrt(n2);
    }
  }

  if (!folded) {
    fragColor = vec4(mix(bg, rimCol, rimAlpha), 1.0);
    return;
  }

  int parity = flips & 1;
  bool isFund = (flips == 0);

  // ---- Primal face classification & edge distance ----
  int pKind = 0;
  float pEdge = 1e5;

  if (uSnub == 0) {
    float s0 = tangentProj(X, uG, uU0);
    float s1 = tangentProj(X, uG, uU1);
    float s2 = tangentProj(X, uG, uU2);
    if (uActive.x && uActive.y && uActive.z) {
      if (s0 >= 0.0 && s1 <= 0.0) pKind = 2;
      else if (s1 >= 0.0 && s2 <= 0.0) pKind = 0;
      else pKind = 1;
    } else if (uActive.x && uActive.y) {
      if (s0 >= 0.0 && s1 <= 0.0) pKind = 2;
      else if (s0 < 0.0) pKind = 1;
      else pKind = 0;
    } else if (uActive.y && uActive.z) {
      if (s1 >= 0.0 && s2 <= 0.0) pKind = 0;
      else if (s1 < 0.0) pKind = 2;
      else pKind = 1;
    } else if (uActive.z && uActive.x) {
      if (s2 >= 0.0 && s0 <= 0.0) pKind = 1;
      else if (s2 < 0.0) pKind = 0;
      else pKind = 2;
    } else if (uActive.x) {
      pKind = s0 >= 0.0 ? 2 : 1;
    } else if (uActive.y) {
      pKind = s1 >= 0.0 ? 0 : 2;
    } else {
      pKind = s2 >= 0.0 ? 1 : 0;
    }

    if (uActive.x) pEdge = min(pEdge, halfRaySegDist(X, uG, uF0, uT0, uU0));
    if (uActive.y) pEdge = min(pEdge, halfRaySegDist(X, uG, uF1, uT1, uU1));
    if (uActive.z) pEdge = min(pEdge, halfRaySegDist(X, uG, uF2, uT2, uU2));
  } else {
    if (parity == 1) {
      float d12 = wallDot(X, uSOU0);
      float d20 = wallDot(X, uSOU1);
      float d01 = wallDot(X, uSOU2);
      if (d12 >= 0.0 && d20 >= 0.0 && d01 >= 0.0) pKind = 3;
      else if (d12 <= d20 && d12 <= d01) pKind = 0;
      else if (d20 <= d01) pKind = 1;
      else pKind = 2;
      pEdge = min(pEdge, segDist(X, uA1, uA2, uSOU0, uSOTA0, uSOTB0));
      pEdge = min(pEdge, segDist(X, uA2, uA0, uSOU1, uSOTA1, uSOTB1));
      pEdge = min(pEdge, segDist(X, uA0, uA1, uSOU2, uSOTA2, uSOTB2));
    } else {
      float x1 = tangentProj(X, uG, uE1);
      float x2 = tangentProj(X, uG, uE2);
      float ang = atan(x2, x1);
      int sec = 5;
      for (int k = 0; k < 5; k++) {
        if (ang >= uEAng[k] && ang < uEAng[k + 1]) { sec = k; break; }
      }
      if (ang < uEAng[0] || ang >= uEAng[5]) sec = 5;
      pKind = uSecKind[sec];
      pEdge = min(pEdge, halfRaySegDist(X, uG, uEQ0, uET0, uEU0));
      pEdge = min(pEdge, halfRaySegDist(X, uG, uEQ1, uET1, uEU1));
      pEdge = min(pEdge, halfRaySegDist(X, uG, uEQ2, uET2, uEU2));
      pEdge = min(pEdge, halfRaySegDist(X, uG, uEQ3, uET3, uEU3));
      pEdge = min(pEdge, halfRaySegDist(X, uG, uEQ4, uET4, uEU4));
      pEdge = min(pEdge, halfRaySegDist(X, uG, uEQ5, uET5, uEU5));
    }
  }

  // ---- Dual edge distance ----
  float dEdge = 1e5;
  if (uMode >= 1) {
    if (uSnub == 0) {
      if (uActive.x) dEdge = min(dEdge, lineAbsDist(X, uN0));
      if (uActive.y) dEdge = min(dEdge, lineAbsDist(X, uN1));
      if (uActive.z) dEdge = min(dEdge, lineAbsDist(X, uN2));
    } else {
      if (parity == 1) {
        float da = geoDist(X, uA0);
        float db = geoDist(X, uA1);
        float dc = geoDist(X, uA2);
        float m1 = min(da, min(db, dc));
        float m2 = max(min(da, db), min(max(da, db), dc));
        dEdge = 0.5 * (m2 - m1);
      } else {
        float ds[7];
        ds[0] = geoDist(X, uG);
        ds[1] = geoDist(X, uEQ0);
        ds[2] = geoDist(X, uEQ1);
        ds[3] = geoDist(X, uEQ2);
        ds[4] = geoDist(X, uEQ3);
        ds[5] = geoDist(X, uEQ4);
        ds[6] = geoDist(X, uEQ5);
        float m1 = 1e5, m2 = 1e5;
        for (int i = 0; i < 7; i++) {
          if (ds[i] < m1) { m2 = m1; m1 = ds[i]; }
          else if (ds[i] < m2) { m2 = ds[i]; }
        }
        dEdge = 0.5 * (m2 - m1);
      }
    }
  }

  // ---- Compose surface color ----
  vec3 col;
  float pWidth = max(pxWorld * 1.45, 0.008 * min(1.0, pxWorld * 90.0));
  if (uGeom == 1) pWidth = pxWorld * 1.5;

  if (uMode == 0) {
    col = faceColor(pKind, parity);
    float edgeCov = 1.0 - smoothstep(pWidth * 0.65, pWidth * 1.45, pEdge);
    col = mix(col, inkCol, edgeCov * 0.92);
  } else if (uMode == 1) {
    col = dualFaceColor(parity);
    float dWidth = pxWorld * 1.55;
    float edgeCov = 1.0 - smoothstep(dWidth * 0.65, dWidth * 1.45, dEdge);
    col = mix(col, inkCol, edgeCov * 0.92);
  } else {
    col = faceColor(pKind, parity);
    float edgeCov = 1.0 - smoothstep(pWidth * 0.65, pWidth * 1.45, pEdge);
    col = mix(col, inkCol, edgeCov * 0.85);
    float dWidth = pxWorld * 1.65;
    float dCov = 1.0 - smoothstep(dWidth * 0.65, dWidth * 1.5, dEdge);
    col = mix(col, dualInk, dCov * 0.95);
  }

  // ---- Mirrors, fundamental triangle highlight, corner marks, and G handle ----
  if (uMirrors == 1) {
    float md = min(lineAbsDist(X, uN0), min(lineAbsDist(X, uN1), lineAbsDist(X, uN2)));
    float mCov = 1.0 - smoothstep(pxWorld * 0.45, pxWorld * 1.25, md);
    col = mix(col, mirrorCol, mCov * (isFund ? 0.72 : 0.30));

    if (isFund) {
      float innerTint = 0.09;
      col = mix(col, vec3(1.0, 0.96, 0.78), innerTint);
    }

    // Crystallographic corner marks at V0, V1, V2
    float rMark = clamp(pxWorld * 10.5, 0.015, 0.09);
    float cm0 = cornerMarkDist(X, uV0, uOrders.x, rMark);
    float cm1 = cornerMarkDist(X, uV1, uOrders.y, rMark);
    float cm2 = cornerMarkDist(X, uV2, uOrders.z, rMark);
    float cm = min(cm0, min(cm1, cm2));
    float cmCov = 1.0 - smoothstep(pxWorld * 0.4, pxWorld * 1.2, cm);
    col = mix(col, inkCol, cmCov * 0.48);

    // Highlighted generator dot G at the central fundamental triangle (unfolded X0 so it never clips at walls/corners)
    float dg = geoDist(X0, uG);
    float rDot = clamp(pxWorld * 9.5, 0.014, 0.14);
    float outerCov = 1.0 - smoothstep(rDot * 1.15, rDot * 1.45, dg);
    float innerCov = 1.0 - smoothstep(rDot * 0.75, rDot * 1.0, dg);
    col = mix(col, vec3(0.10, 0.10, 0.12), outerCov * 0.9);
    col = mix(col, vec3(1.0, 0.78, 0.08), innerCov);
  }

  // Apply 3D sphere shading if in Sphere view
  if (uGeom == 0 && uChart == 1) {
    col = col * sphereShade + vec3(specShade);
    col = mix(col, rimCol, rimAlpha * 0.55);
    col = mix(bg, col, mask);
  } else if (uGeom == 2) {
    col = mix(col, rimCol, rimAlpha * 0.85);
  }

  fragColor = vec4(col, 1.0);
}
`;

function compile(gl, type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(s);
    gl.deleteShader(s);
    throw new Error('Wythoff tiling shader error: ' + log);
  }
  return s;
}

export function createTilingRenderer(gl) {
  const vs = compile(gl, gl.VERTEX_SHADER, VS);
  const fs = compile(gl, gl.FRAGMENT_SHADER, FS);
  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    throw new Error('Wythoff tiling link error: ' + gl.getProgramInfoLog(prog));
  }

  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const vbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, 'aPos');
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);

  const u = {};
  const names = [
    'uRes', 'uGeom', 'uChart', 'uMode', 'uSnub', 'uMirrors', 'uDark',
    'uZoom', 'uCamE', 'uCam3',
    'uN0', 'uN1', 'uN2', 'uV0', 'uV1', 'uV2', 'uOrders',
    'uG', 'uActive', 'uF0', 'uF1', 'uF2', 'uT0', 'uT1', 'uT2', 'uU0', 'uU1', 'uU2',
    'uA0', 'uA1', 'uA2',
    'uSOU0', 'uSOU1', 'uSOU2', 'uSOTA0', 'uSOTA1', 'uSOTA2', 'uSOTB0', 'uSOTB1', 'uSOTB2',
    'uE1', 'uE2',
  ];
  for (const n of names) u[n] = gl.getUniformLocation(prog, n);
  for (let i = 0; i < 6; i++) {
    u['uEQ' + i] = gl.getUniformLocation(prog, 'uEQ' + i);
    u['uET' + i] = gl.getUniformLocation(prog, 'uET' + i);
    u['uEU' + i] = gl.getUniformLocation(prog, 'uEU' + i);
    u['uEAng' + i] = gl.getUniformLocation(prog, `uEAng[${i}]`);
    u['uSecKind' + i] = gl.getUniformLocation(prog, `uSecKind[${i}]`);
  }

  return {
    draw({ width, height, tri, data, snub, mode, chart, mirrors, dark, zoom, camE, cam3 }) {
      gl.viewport(0, 0, width, height);
      gl.disable(gl.DEPTH_TEST);
      gl.useProgram(prog);
      gl.bindVertexArray(vao);

      gl.uniform2f(u.uRes, width, height);
      gl.uniform1i(u.uGeom, tri.geom === 'S' ? 0 : tri.geom === 'E' ? 1 : 2);
      gl.uniform1i(u.uChart, chart);
      gl.uniform1i(u.uMode, mode === 'dual' ? 1 : mode === 'both' ? 2 : 0);
      gl.uniform1i(u.uSnub, snub ? 1 : 0);
      gl.uniform1i(u.uMirrors, mirrors ? 1 : 0);
      gl.uniform1i(u.uDark, dark ? 1 : 0);

      gl.uniform1f(u.uZoom, zoom);
      gl.uniform2f(u.uCamE, camE[0], camE[1]);
      // Convert row-major 3x3 cam3 to GLSL column-major
      const c = cam3;
      gl.uniformMatrix3fv(u.uCam3, false, new Float32Array([
        c[0], c[3], c[6],
        c[1], c[4], c[7],
        c[2], c[5], c[8],
      ]));

      gl.uniform3fv(u.uN0, tri.N[0]);
      gl.uniform3fv(u.uN1, tri.N[1]);
      gl.uniform3fv(u.uN2, tri.N[2]);
      gl.uniform3fv(u.uV0, tri.V[0]);
      gl.uniform3fv(u.uV1, tri.V[1]);
      gl.uniform3fv(u.uV2, tri.V[2]);
      gl.uniform3i(
        u.uOrders,
        tri.orders[0] === Infinity ? 999 : tri.orders[0],
        tri.orders[1] === Infinity ? 999 : tri.orders[1],
        tri.orders[2] === Infinity ? 999 : tri.orders[2],
      );

      gl.uniform3fv(u.uG, data.G);
      gl.uniform3i(u.uActive, data.active[0] ? 1 : 0, data.active[1] ? 1 : 0, data.active[2] ? 1 : 0);
      gl.uniform3fv(u.uF0, data.F[0]);
      gl.uniform3fv(u.uF1, data.F[1]);
      gl.uniform3fv(u.uF2, data.F[2]);
      gl.uniform3fv(u.uT0, data.T[0]);
      gl.uniform3fv(u.uT1, data.T[1]);
      gl.uniform3fv(u.uT2, data.T[2]);
      gl.uniform3fv(u.uU0, data.U[0]);
      gl.uniform3fv(u.uU1, data.U[1]);
      gl.uniform3fv(u.uU2, data.U[2]);

      if (snub && data.snubPack) {
        const sp = data.snubPack;
        gl.uniform3fv(u.uA0, sp.A[0]);
        gl.uniform3fv(u.uA1, sp.A[1]);
        gl.uniform3fv(u.uA2, sp.A[2]);
        gl.uniform3fv(u.uSOU0, sp.oddSegs[0].U);
        gl.uniform3fv(u.uSOU1, sp.oddSegs[1].U);
        gl.uniform3fv(u.uSOU2, sp.oddSegs[2].U);
        gl.uniform3fv(u.uSOTA0, sp.oddSegs[0].TA);
        gl.uniform3fv(u.uSOTA1, sp.oddSegs[1].TA);
        gl.uniform3fv(u.uSOTA2, sp.oddSegs[2].TA);
        gl.uniform3fv(u.uSOTB0, sp.oddSegs[0].TB);
        gl.uniform3fv(u.uSOTB1, sp.oddSegs[1].TB);
        gl.uniform3fv(u.uSOTB2, sp.oddSegs[2].TB);
        gl.uniform3fv(u.uE1, sp.e1);
        gl.uniform3fv(u.uE2, sp.e2);
        for (let i = 0; i < 6; i++) {
          gl.uniform3fv(u['uEQ' + i], sp.evenEdges[i].Q);
          gl.uniform3fv(u['uET' + i], sp.evenEdges[i].tg);
          gl.uniform3fv(u['uEU' + i], sp.evenEdges[i].n);
          gl.uniform1f(u['uEAng' + i], sp.evenEdges[i].ang);
          gl.uniform1i(u['uSecKind' + i], sp.sectorKinds[i]);
        }
      }

      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.bindVertexArray(null);
    },
  };
}
