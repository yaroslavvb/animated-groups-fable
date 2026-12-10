// fluid-bloom-gl.js — Subtle Pavel Dobryakov-style 4-level Kawase/tent mip bloom pass
// for fluid Jets & Fluid prints, preserving #090e10 dark ground, pixel-exact #f3faf8 light ground,
// and premultiplied scene.a alpha across composite.

import { defineFlag, flag } from './flags.js';
import {
  QUAD_VS,
  stageProgramSpec,
  finalizeStagedProgram,
  cleanupStagedPrograms,
  createFbo,
  deleteFbo,
} from './gl-utils.js';

export const BLOOM_FLAG = defineFlag('fluid.bloom', true, {
  desc: 'Subtle Pavel Dobryakov-style mip bloom glow for fluid Jets & Fluid prints',
});

const BLOOM_PREFILTER_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uScene;
uniform vec2 uTexelSize;
uniform float uDark;
uniform float uThreshold;
uniform float uKnee;
uniform int uShineCount;
uniform vec4 uShinePos[4]; // (u, v, radUv, strength)
uniform vec4 uShineCol[4]; // (r, g, b, 0)
uniform float uShineAspect;
out vec4 o;
void main() {
  vec2 uv = gl_FragCoord.xy * uTexelSize;
  vec4 s = texture(uScene, uv);
  vec3 shineAdd = vec3(0.0);
  if (uShineCount > 0 && s.a > 1e-4) {
    for (int i = 0; i < 4; i++) {
      if (i >= uShineCount) break;
      vec4 sp = uShinePos[i];
      vec2 d = vec2((uv.x - sp.x) * uShineAspect, uv.y - sp.y);
      float r = max(1e-4, sp.z);
      float d2 = dot(d, d) / (r * r);
      if (d2 < 16.0) {
        float g = exp(-d2 * 0.45) * sp.w * s.a;
        vec3 sc = mix(uShineCol[i].rgb, vec3(1.0), uDark > 0.5 ? 0.55 : 0.35);
        shineAdd += sc * g;
      }
    }
  }
  float a = s.a;
  if (a <= 1e-4) {
    o = vec4(0.0);
    return;
  }
  vec3 col = clamp(s.rgb / a, 0.0, 1.0);
  if (uDark > 0.5) {
    float br = max(col.r, max(col.g, col.b));
    float rq = clamp(br - (uThreshold - uKnee), 0.0, 2.0 * uKnee);
    rq = (rq * rq) / max(1e-5, 4.0 * uKnee);
    float w = max(rq, br - uThreshold) / max(br, 1e-4);
    o = vec4(col * max(0.0, w) * a + shineAdd, 1.0);
  } else {
    float inkMask = smoothstep(0.06, 0.22, length(col - vec3(0.953, 0.980, 0.973)));
    o = vec4(col * inkMask * a + shineAdd * 0.45, 1.0);
  }
}`;

const BLOOM_DOWNSAMPLE_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uTex;
uniform vec2 uSrcTexelSize;
uniform vec2 uDstTexelSize;
out vec4 o;
void main() {
  vec2 uv = gl_FragCoord.xy * uDstTexelSize;
  vec2 d = uSrcTexelSize;
  vec3 c = texture(uTex, uv + vec2(-d.x, -d.y)).rgb
         + texture(uTex, uv + vec2( d.x, -d.y)).rgb
         + texture(uTex, uv + vec2(-d.x,  d.y)).rgb
         + texture(uTex, uv + vec2( d.x,  d.y)).rgb;
  o = vec4(0.25 * c, 1.0);
}`;

const BLOOM_UPSAMPLE_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uTex;
uniform vec2 uSrcTexelSize;
uniform vec2 uDstTexelSize;
out vec4 o;
void main() {
  vec2 uv = gl_FragCoord.xy * uDstTexelSize;
  vec2 d = uSrcTexelSize;
  vec3 sum = 4.0 * texture(uTex, uv).rgb;
  sum += 2.0 * (
    texture(uTex, uv + vec2(-d.x,  0.0)).rgb +
    texture(uTex, uv + vec2( d.x,  0.0)).rgb +
    texture(uTex, uv + vec2( 0.0, -d.y)).rgb +
    texture(uTex, uv + vec2( 0.0,  d.y)).rgb
  );
  sum += (
    texture(uTex, uv + vec2(-d.x, -d.y)).rgb +
    texture(uTex, uv + vec2( d.x, -d.y)).rgb +
    texture(uTex, uv + vec2(-d.x,  d.y)).rgb +
    texture(uTex, uv + vec2( d.x,  d.y)).rgb
  );
  o = vec4(sum * (1.0 / 16.0), 1.0);
}`;

const BLOOM_COMPOSITE_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uScene;
uniform sampler2D uBloom;
uniform vec2 uTexelSize;
uniform float uDark;
uniform float uIntensity;
uniform int uShineCount;
uniform vec4 uShinePos[4];
uniform vec4 uShineCol[4];
uniform float uShineAspect;
out vec4 o;
void main() {
  vec2 uv = gl_FragCoord.xy * uTexelSize;
  vec4 s = texture(uScene, uv);
  if (s.a <= 1e-4) {
    o = vec4(0.0);
    return;
  }
  vec3 b = texture(uBloom, uv).rgb;
  float mask = 1.0;
  if (uDark <= 0.5) {
    vec3 col = clamp(s.rgb / s.a, 0.0, 1.0);
    mask = smoothstep(0.015, 0.08, length(col - vec3(0.953, 0.980, 0.973)));
  }
  vec3 glint = vec3(0.0);
  if (uShineCount > 0) {
    for (int i = 0; i < 4; i++) {
      if (i >= uShineCount) break;
      vec4 sp = uShinePos[i];
      vec2 d = vec2((uv.x - sp.x) * uShineAspect, uv.y - sp.y);
      float rCore = max(1e-4, 0.42 * sp.z);
      float d2 = dot(d, d) / (rCore * rCore);
      if (d2 < 9.0) {
        float k = exp(-d2) * min(1.0, 0.55 * sp.w) * s.a;
        glint += (uDark > 0.5 ? mix(uShineCol[i].rgb, vec3(1.0), 0.72) : vec3(0.99, 0.995, 1.0)) * k;
      }
    }
  }
  vec3 outRgb = clamp(s.rgb + b * (uIntensity * mask * s.a) + glint, 0.0, s.a);
  o = vec4(outRgb, s.a);
}`;

export const BLOOM_SHADERS = Object.freeze({
  QUAD_VS,
  BLOOM_PREFILTER_FS,
  BLOOM_DOWNSAMPLE_FS,
  BLOOM_UPSAMPLE_FS,
  BLOOM_COMPOSITE_FS,
});

/**
 * Compute the 4 mip pyramid dimensions (1/2, 1/4, 1/8, 1/16, capped <= 256 on phones).
 */
export function computeBloomMipSizes(wPx, hPx, isPhone = false, isTouch = false) {
  let w0 = Math.max(1, wPx >> 1);
  let h0 = Math.max(1, hPx >> 1);
  const maxMip0 = isPhone ? 256 : (isTouch ? 512 : 0);
  if (maxMip0 > 0) {
    const m = Math.max(w0, h0);
    if (m > maxMip0) {
      const s = maxMip0 / m;
      w0 = Math.max(1, Math.round(w0 * s));
      h0 = Math.max(1, Math.round(h0 * s));
    }
  }
  const sizes = [{ w: w0, h: h0 }];
  for (let i = 1; i < 4; i++) {
    sizes.push({
      w: Math.max(1, sizes[i - 1].w >> 1),
      h: Math.max(1, sizes[i - 1].h >> 1),
    });
  }
  return sizes;
}

/**
 * Create the Pavel Dobryakov-style 4-level mip bloom pass.
 */
export function createFluidBloomPass(gl, emptyVao = null, { isPhone = false, isTouch = false, perf = null } = {}) {
  const ownsVao = !emptyVao;
  const vao = emptyVao || gl.createVertexArray();
  let perfHooks = perf || null;
  let failed = false;
  let ready = false;
  const parallelExt = typeof gl.getExtension === 'function' ? gl.getExtension('KHR_parallel_shader_compile') : null;
  const hasParallelCompile = !!(parallelExt && typeof parallelExt.COMPLETION_STATUS_KHR === 'number');

  const stageProgram = (fsSrc) => stageProgramSpec(gl, [QUAD_VS, fsSrc, { label: 'fluid-bloom-gl link failed' }]);

  let prefilterP = null;
  let downsampleP = null;
  let upsampleP = null;
  let compositeP = null;
  let allPrograms = [];
  let pendingPrograms = null;

  try {
    pendingPrograms = [
      stageProgram(BLOOM_PREFILTER_FS),
      stageProgram(BLOOM_DOWNSAMPLE_FS),
      stageProgram(BLOOM_UPSAMPLE_FS),
      stageProgram(BLOOM_COMPOSITE_FS),
    ];
  } catch {
    failed = true;
    cleanupStagedPrograms(gl, pendingPrograms);
    pendingPrograms = null;
  }

  function pollReady() {
    if (ready) return true;
    if (failed || !pendingPrograms) return false;
    if (hasParallelCompile) {
      for (let i = 0; i < pendingPrograms.length; i++) {
        if (!gl.getProgramParameter(pendingPrograms[i].prog, parallelExt.COMPLETION_STATUS_KHR)) {
          return false;
        }
      }
    }
    try {
      const finalized = pendingPrograms.map((st) => finalizeStagedProgram(gl, st));
      pendingPrograms = null;
      [prefilterP, downsampleP, upsampleP, compositeP] = finalized;
      allPrograms = finalized;
      ready = true;
      return true;
    } catch {
      failed = true;
      cleanupStagedPrograms(gl, pendingPrograms);
      pendingPrograms = null;
      for (const p of allPrograms) {
        try { gl.deleteProgram(p.prog); } catch { /* ignore */ }
      }
      allPrograms = [];
      return false;
    }
  }

  if (!hasParallelCompile && !failed) pollReady();

  const createRgba8Fbo = (w, h) => createFbo(gl, w, h, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR);

  let scene = null;
  let mips = [];

  function ensureFbos(wPx, hPx) {
    if (scene && scene.w === wPx && scene.h === hPx && mips.length === 4) return true;
    deleteFbo(gl, scene);
    for (const m of mips) deleteFbo(gl, m);
    scene = createRgba8Fbo(wPx, hPx);
    const sizes = computeBloomMipSizes(wPx, hPx, isPhone, isTouch);
    mips = sizes.map((s) => createRgba8Fbo(s.w, s.h));
    return true;
  }

  function bindUnit(tex, unit) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    return unit;
  }

  function drawPass(fbo, w, h) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.viewport(0, 0, w, h);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (perfHooks && typeof perfHooks.addCount === 'function') perfHooks.addCount('fboPasses', 1);
  }

  return {
    setPerf(p) { perfHooks = p || null; },
    isReady: () => ready,
    pollReady,
    warm(wPx = 64, hPx = 64) {
      if (failed || !gl) return false;
      if (!pollReady()) return false;
      return ensureFbos(Math.max(16, wPx), Math.max(16, hPx));
    },

    beginScene(wPx, hPx) {
      if (failed || !flag('fluid.bloom') || !gl || !(wPx > 0) || !(hPx > 0)) return false;
      if (!pollReady()) return false;
      const wi = Math.max(1, Math.round(wPx));
      const hi = Math.max(1, Math.round(hPx));
      ensureFbos(wi, hi);
      gl.bindFramebuffer(gl.FRAMEBUFFER, scene.fbo);
      gl.viewport(0, 0, scene.w, scene.h);
      gl.disable(gl.SCISSOR_TEST);
      gl.disable(gl.BLEND);
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.CULL_FACE);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      return true;
    },

    sceneFbo: () => scene,
    sceneTex: () => (scene ? scene.tex : null),

    endAndComposite({ dark = false, wPx = 0, hPx = 0, targetFbo = null, intensityScale = 1.0, levels = undefined, motionAlpha = 0, paintShine = null, fast = false } = {}) {
      if (failed || !scene || mips.length !== 4) return false;
      const outW = wPx > 0 ? Math.round(wPx) : scene.w;
      const outH = hPx > 0 ? Math.round(hPx) : scene.h;
      const isDark = dark ? 1.0 : 0.0;
      const scale = Number.isFinite(intensityScale) ? Math.max(0, intensityScale) : 1.0;
      const mAlpha = Number.isFinite(motionAlpha) ? Math.max(0, Math.min(1, motionAlpha)) : 0;
      const baseLevels = Number.isFinite(levels)
        ? Math.max(1, Math.min(4, Math.round(levels)))
        : 4;
      const singleMip = Boolean(fast) || (isPhone && mAlpha > 0.25) || (!isPhone && isTouch && mAlpha > 0.35 && outW * outH > 2.0e6);
      const activeLevels = singleMip ? 1 : (mAlpha > 0.35 ? Math.min(2, baseLevels) : baseLevels);
      const startIdx = (mips[0].w > 640 || mips[0].h > 640) ? 1 : 0;
      const endIdx = Math.min(4, startIdx + activeLevels);

      gl.disable(gl.SCISSOR_TEST);
      gl.disable(gl.BLEND);
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.CULL_FACE);
      gl.bindVertexArray(vao);

      const shineList = Array.isArray(paintShine) ? paintShine : [];
      const shineCount = Math.min(4, shineList.length);
      const shinePosBuf = new Float32Array(16);
      const shineColBuf = new Float32Array(16);
      for (let i = 0; i < shineCount; i++) {
        const sp = shineList[i];
        const o4 = i * 4;
        shinePosBuf[o4] = sp.u;
        shinePosBuf[o4 + 1] = sp.v;
        shinePosBuf[o4 + 2] = sp.radUv;
        shinePosBuf[o4 + 3] = sp.strength;
        shineColBuf[o4] = sp.r;
        shineColBuf[o4 + 1] = sp.g;
        shineColBuf[o4 + 2] = sp.b;
        shineColBuf[o4 + 3] = 0;
      }
      const shineAspect = outW / Math.max(1, outH);

      // 1. Prefilter scene -> mips[startIdx]
      gl.useProgram(prefilterP.prog);
      gl.uniform1i(prefilterP.u.uScene, bindUnit(scene.tex, 0));
      gl.uniform2f(prefilterP.u.uTexelSize, 1 / mips[startIdx].w, 1 / mips[startIdx].h);
      gl.uniform1f(prefilterP.u.uDark, isDark);
      gl.uniform1f(prefilterP.u.uThreshold, 0.34);
      gl.uniform1f(prefilterP.u.uKnee, 0.25);
      if (prefilterP.u.uShineCount !== undefined && prefilterP.u.uShineCount !== null) {
        gl.uniform1i(prefilterP.u.uShineCount, shineCount);
        gl.uniform1f(prefilterP.u.uShineAspect, shineAspect);
        if (shineCount > 0) {
          gl.uniform4fv(prefilterP.u.uShinePos, shinePosBuf);
          gl.uniform4fv(prefilterP.u.uShineCol, shineColBuf);
        }
      }
      drawPass(mips[startIdx].fbo, mips[startIdx].w, mips[startIdx].h);

      // 2. Downsample mips[startIdx] -> ... -> mips[endIdx - 1]
      gl.useProgram(downsampleP.prog);
      for (let i = startIdx + 1; i < endIdx; i++) {
        const src = mips[i - 1];
        const dst = mips[i];
        gl.uniform1i(downsampleP.u.uTex, bindUnit(src.tex, 0));
        gl.uniform2f(downsampleP.u.uSrcTexelSize, 1 / src.w, 1 / src.h);
        gl.uniform2f(downsampleP.u.uDstTexelSize, 1 / dst.w, 1 / dst.h);
        drawPass(dst.fbo, dst.w, dst.h);
      }

      // 3. Tent upsample mips[endIdx - 1] -> ... -> mips[startIdx] (0.5/0.5 blend avoids RGBA8 clamping)
      if (endIdx > startIdx + 1) {
        gl.enable(gl.BLEND);
        gl.blendColor(0.5, 0.5, 0.5, 0.5);
        gl.blendFunc(gl.CONSTANT_COLOR, gl.CONSTANT_COLOR);
        gl.useProgram(upsampleP.prog);
        for (let i = endIdx - 1; i >= startIdx + 1; i--) {
          const src = mips[i];
          const dst = mips[i - 1];
          gl.uniform1i(upsampleP.u.uTex, bindUnit(src.tex, 0));
          gl.uniform2f(upsampleP.u.uSrcTexelSize, 1 / src.w, 1 / src.h);
          gl.uniform2f(upsampleP.u.uDstTexelSize, 1 / dst.w, 1 / dst.h);
          drawPass(dst.fbo, dst.w, dst.h);
        }
        gl.disable(gl.BLEND);
      }

      // 4. Composite scene + mips[startIdx] -> targetFbo (default null), smoothly attenuating during fast motion
      const intensity = (dark ? 0.36 : 0.10) * scale * (1 - 0.65 * mAlpha);
      gl.useProgram(compositeP.prog);
      gl.uniform1i(compositeP.u.uScene, bindUnit(scene.tex, 0));
      gl.uniform1i(compositeP.u.uBloom, bindUnit(mips[startIdx].tex, 1));
      gl.uniform2f(compositeP.u.uTexelSize, 1 / outW, 1 / outH);
      gl.uniform1f(compositeP.u.uDark, isDark);
      gl.uniform1f(compositeP.u.uIntensity, intensity);
      if (compositeP.u.uShineCount !== undefined && compositeP.u.uShineCount !== null) {
        gl.uniform1i(compositeP.u.uShineCount, shineCount);
        gl.uniform1f(compositeP.u.uShineAspect, shineAspect);
        if (shineCount > 0) {
          gl.uniform4fv(compositeP.u.uShinePos, shinePosBuf);
          gl.uniform4fv(compositeP.u.uShineCol, shineColBuf);
        }
      }
      drawPass(targetFbo || null, outW, outH);

      gl.bindVertexArray(null);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, null);
      return true;
    },

    dispose() {
      cleanupStagedPrograms(gl, pendingPrograms);
      pendingPrograms = null;
      ready = false;
      for (const p of allPrograms) {
        try { gl.deleteProgram(p.prog); } catch { /* ignore */ }
      }
      allPrograms = [];
      prefilterP = downsampleP = upsampleP = compositeP = null;
      deleteFbo(gl, scene);
      scene = null;
      for (const m of mips) deleteFbo(gl, m);
      mips = [];
      if (ownsVao && vao && typeof gl.deleteVertexArray === 'function') {
        gl.deleteVertexArray(vao);
      }
    },
  };
}
