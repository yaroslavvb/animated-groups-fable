// gl-solid.js — WebGL2 3D flat-shaded polyhedron + wireframe + dual renderer for S^2.

const VS_SOLID = `#version 300 es
in vec3 aPos;
in vec3 aNorm;
in vec3 aCol;

uniform mat3 uView;
uniform float uAspect;
uniform float uZoom;

out vec3 vNorm;
out vec3 vCol;

void main() {
  vec3 p = uView * aPos * uZoom;
  // Perspective projection (camera at z = +3.3 looking toward origin)
  float camZ = 3.35;
  float z = camZ - p.z;
  float f = 2.45 / max(0.4, z);
  vec2 ndc = vec2(p.x * f / max(1.0, uAspect), p.y * f / max(1.0, 1.0 / uAspect));
  float depth = clamp((camZ - p.z - 0.5) / 5.5, -1.0, 1.0);
  gl_Position = vec4(ndc, depth, 1.0);
  vNorm = normalize(uView * aNorm);
  vCol = aCol;
}
`;

const FS_SOLID = `#version 300 es
precision highp float;

in vec3 vNorm;
in vec3 vCol;
uniform int uFlat;
out vec4 fragColor;

void main() {
  if (uFlat == 1) {
    fragColor = vec4(vCol, 1.0);
    return;
  }
  vec3 n = normalize(vNorm);
  if (!gl_FrontFacing) n = -n;
  vec3 l1 = normalize(vec3(-0.45, 0.62, 0.78));
  vec3 l2 = normalize(vec3(0.65, -0.35, 0.35));
  float diff1 = max(0.0, dot(n, l1));
  float diff2 = max(0.0, dot(n, l2));
  vec3 h1 = normalize(l1 + vec3(0.0, 0.0, 1.0));
  float spec = pow(max(0.0, dot(n, h1)), 28.0) * 0.14;
  vec3 col = vCol * (0.44 + 0.52 * diff1 + 0.18 * diff2) + vec3(spec);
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
    throw new Error('Wythoff solid shader error: ' + log);
  }
  return s;
}

function facePalette(kind, dark) {
  if (!dark) {
    if (kind === 0) return [0.16, 0.47, 0.71];
    if (kind === 1) return [0.85, 0.43, 0.16];
    if (kind === 2) return [0.15, 0.62, 0.48];
    if (kind === 3) return [0.95, 0.87, 0.58];
    return [0.94, 0.91, 0.85]; // Catalan dual
  }
  if (kind === 0) return [0.24, 0.57, 0.82];
  if (kind === 1) return [0.88, 0.50, 0.24];
  if (kind === 2) return [0.22, 0.69, 0.55];
  if (kind === 3) return [0.76, 0.65, 0.32];
  return [0.25, 0.26, 0.31];
}

function buildBuffers(mesh, verts, edgeColor, dark) {
  const triPos = [], triNorm = [], triCol = [];
  for (const f of mesh.faces) {
    const c = facePalette(f.kind, dark);
    const vs = f.verts;
    const n = f.normal;
    for (let i = 1; i + 1 < vs.length; i++) {
      const a = verts[vs[0]], b = verts[vs[i]], d = verts[vs[i + 1]];
      triPos.push(a[0], a[1], a[2], b[0], b[1], b[2], d[0], d[1], d[2]);
      triNorm.push(n[0], n[1], n[2], n[0], n[1], n[2], n[0], n[1], n[2]);
      triCol.push(c[0], c[1], c[2], c[0], c[1], c[2], c[0], c[1], c[2]);
    }
  }

  const linePos = [], lineNorm = [], lineCol = [];
  for (const [ia, ib] of mesh.edges) {
    const a = verts[ia], b = verts[ib];
    // Slight outward push so lines sit cleanly above face triangles
    linePos.push(a[0] * 1.003, a[1] * 1.003, a[2] * 1.003, b[0] * 1.003, b[1] * 1.003, b[2] * 1.003);
    lineNorm.push(0, 0, 1, 0, 0, 1);
    lineCol.push(edgeColor[0], edgeColor[1], edgeColor[2], edgeColor[0], edgeColor[1], edgeColor[2]);
  }

  return {
    triCount: triPos.length / 3,
    triPos: new Float32Array(triPos),
    triNorm: new Float32Array(triNorm),
    triCol: new Float32Array(triCol),
    lineCount: linePos.length / 3,
    linePos: new Float32Array(linePos),
    lineNorm: new Float32Array(lineNorm),
    lineCol: new Float32Array(lineCol),
  };
}

export function createSolidRenderer(gl) {
  const vs = compile(gl, gl.VERTEX_SHADER, VS_SOLID);
  const fs = compile(gl, gl.FRAGMENT_SHADER, FS_SOLID);
  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    throw new Error('Wythoff solid link error: ' + gl.getProgramInfoLog(prog));
  }

  const vao = gl.createVertexArray();
  const posBuf = gl.createBuffer();
  const normBuf = gl.createBuffer();
  const colBuf = gl.createBuffer();

  const aPos = gl.getAttribLocation(prog, 'aPos');
  const aNorm = gl.getAttribLocation(prog, 'aNorm');
  const aCol = gl.getAttribLocation(prog, 'aCol');

  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
  gl.enableVertexAttribArray(aPos);
  gl.vertexAttribPointer(aPos, 3, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ARRAY_BUFFER, normBuf);
  gl.enableVertexAttribArray(aNorm);
  gl.vertexAttribPointer(aNorm, 3, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ARRAY_BUFFER, colBuf);
  gl.enableVertexAttribArray(aCol);
  gl.vertexAttribPointer(aCol, 3, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);

  const uView = gl.getUniformLocation(prog, 'uView');
  const uAspect = gl.getUniformLocation(prog, 'uAspect');
  const uZoom = gl.getUniformLocation(prog, 'uZoom');
  const uFlat = gl.getUniformLocation(prog, 'uFlat');

  function uploadAndDraw(pos, norm, col, drawMode, count, flat) {
    if (!count) return;
    gl.uniform1i(uFlat, flat ? 1 : 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
    gl.bufferData(gl.ARRAY_BUFFER, pos, gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, normBuf);
    gl.bufferData(gl.ARRAY_BUFFER, norm, gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, colBuf);
    gl.bufferData(gl.ARRAY_BUFFER, col, gl.DYNAMIC_DRAW);
    gl.drawArrays(drawMode, 0, count);
  }

  return {
    draw({ width, height, poly, mode, dark, zoom, viewMat, mirrors }) {
      gl.viewport(0, 0, width, height);
      if (dark) gl.clearColor(0.075, 0.075, 0.090, 1);
      else gl.clearColor(0.965, 0.962, 0.949, 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      if (!poly) return;

      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LESS);
      gl.useProgram(prog);
      gl.bindVertexArray(vao);

      const m = viewMat;
      // viewMat maps world -> view; GLSL mat3 is column-major
      gl.uniformMatrix3fv(uView, false, new Float32Array([
        m[0], m[3], m[6],
        m[1], m[4], m[7],
        m[2], m[5], m[8],
      ]));
      gl.uniform1f(uAspect, width / Math.max(1, height));
      gl.uniform1f(uZoom, zoom);

      const ink = dark ? [0.92, 0.92, 0.95] : [0.11, 0.11, 0.14];
      const dualInk = dark ? [0.98, 0.56, 0.28] : [0.76, 0.22, 0.08];

      if (mode === 'dual' && poly.dual) {
        const b = buildBuffers(poly.dual, poly.dual.normVerts, ink, dark);
        gl.enable(gl.POLYGON_OFFSET_FILL);
        gl.polygonOffset(1.0, 1.0);
        uploadAndDraw(b.triPos, b.triNorm, b.triCol, gl.TRIANGLES, b.triCount, false);
        gl.disable(gl.POLYGON_OFFSET_FILL);
        uploadAndDraw(b.linePos, b.lineNorm, b.lineCol, gl.LINES, b.lineCount, true);
      } else {
        const b = buildBuffers(poly.primal, poly.primal.verts, ink, dark);
        gl.enable(gl.POLYGON_OFFSET_FILL);
        gl.polygonOffset(1.0, 1.0);
        uploadAndDraw(b.triPos, b.triNorm, b.triCol, gl.TRIANGLES, b.triCount, false);
        gl.disable(gl.POLYGON_OFFSET_FILL);
        uploadAndDraw(b.linePos, b.lineNorm, b.lineCol, gl.LINES, b.lineCount, true);

        if (mode === 'both' && poly.dual) {
          const bd = buildBuffers(poly.dual, poly.dual.verts, dualInk, dark);
          uploadAndDraw(bd.linePos, bd.lineNorm, bd.lineCol, gl.LINES, bd.lineCount, true);
        }
      }

      // Draw a subtle gold marker dot at G on the primal solid (when mirrors overlay is on)
      if (mirrors && poly.G && mode !== 'dual') {
        const g = poly.G;
        const r = 0.036;
        // Build tiny octahedron/billboard around G * 1.02
        const gx = g[0] * 1.02, gy = g[1] * 1.02, gz = g[2] * 1.02;
        const pts = [
          [gx + r, gy, gz], [gx - r, gy, gz],
          [gx, gy + r, gz], [gx, gy - r, gz],
          [gx, gy, gz + r], [gx, gy, gz - r],
        ];
        const oct = [
          [0, 2, 4], [2, 1, 4], [1, 3, 4], [3, 0, 4],
          [2, 0, 5], [1, 2, 5], [3, 1, 5], [0, 3, 5],
        ];
        const gp = [], gn = [], gc = [];
        for (const [i, j, k] of oct) {
          gp.push(...pts[i], ...pts[j], ...pts[k]);
          gn.push(gx, gy, gz, gx, gy, gz, gx, gy, gz);
          gc.push(1.0, 0.78, 0.08, 1.0, 0.78, 0.08, 1.0, 0.78, 0.08);
        }
        uploadAndDraw(new Float32Array(gp), new Float32Array(gn), new Float32Array(gc), gl.TRIANGLES, 24, true);
      }

      gl.bindVertexArray(null);
      gl.disable(gl.DEPTH_TEST);
    },
  };
}
