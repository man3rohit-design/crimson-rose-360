/* ==========================================================================
   Crimson Rose — 360° Interactive WebGL + 2D Sparkle Trail
   Pure Vanilla HTML / CSS / JavaScript (Zero External Dependencies)
   ========================================================================== */

(() => {
  'use strict';

  /* ------------------------------------------------------------------------
     Minimal deterministic PRNG so geometry is rich and consistent every load
     ------------------------------------------------------------------------ */
  function createRng(seed) {
    let s = seed >>> 0;
    return () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  /* ------------------------------------------------------------------------
     Lightweight Vector & Matrix Math (Column-Major Float32Arrays for WebGL)
     ------------------------------------------------------------------------ */
  const vec3 = {
    sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; },
    add(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; },
    scale(a, s) { return [a[0] * s, a[1] * s, a[2] * s]; },
    cross(a, b) {
      return [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
      ];
    },
    normalize(a) {
      const len = Math.hypot(a[0], a[1], a[2]) || 1;
      return [a[0] / len, a[1] / len, a[2] / len];
    },
    dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; },
  };

  const mat4 = {
    identity() {
      const m = new Float32Array(16);
      m[0] = m[5] = m[10] = m[15] = 1;
      return m;
    },
    multiply(a, b) {
      const out = new Float32Array(16);
      for (let col = 0; col < 4; col++) {
        const b0 = b[col * 4];
        const b1 = b[col * 4 + 1];
        const b2 = b[col * 4 + 2];
        const b3 = b[col * 4 + 3];
        out[col * 4]     = a[0] * b0 + a[4] * b1 + a[8]  * b2 + a[12] * b3;
        out[col * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9]  * b2 + a[13] * b3;
        out[col * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
        out[col * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
      }
      return out;
    },
    perspective(fovy, aspect, near, far) {
      const f = 1 / Math.tan(fovy * 0.5);
      const nf = 1 / (near - far);
      const out = new Float32Array(16);
      out[0] = f / aspect;
      out[5] = f;
      out[10] = (far + near) * nf;
      out[11] = -1;
      out[14] = (2 * far * near) * nf;
      return out;
    },
    lookAt(eye, target, up) {
      const z = vec3.normalize(vec3.sub(eye, target));
      const x = vec3.normalize(vec3.cross(up, z));
      const y = vec3.cross(z, x);
      const out = new Float32Array(16);
      out[0] = x[0]; out[1] = y[0]; out[2]  = z[0]; out[3]  = 0;
      out[4] = x[1]; out[5] = y[1]; out[6]  = z[1]; out[7]  = 0;
      out[8] = x[2]; out[9] = y[2]; out[10] = z[2]; out[11] = 0;
      out[12] = -vec3.dot(x, eye);
      out[13] = -vec3.dot(y, eye);
      out[14] = -vec3.dot(z, eye);
      out[15] = 1;
      return out;
    },
    translate(x, y, z) {
      const m = mat4.identity();
      m[12] = x; m[13] = y; m[14] = z;
      return m;
    },
    scale(x, y, z) {
      const m = new Float32Array(16);
      m[0] = x; m[5] = y; m[10] = z; m[15] = 1;
      return m;
    },
    rotateX(a) {
      const c = Math.cos(a), s = Math.sin(a);
      const m = mat4.identity();
      m[5] = c; m[6] = s; m[9] = -s; m[10] = c;
      return m;
    },
    rotateY(a) {
      const c = Math.cos(a), s = Math.sin(a);
      const m = mat4.identity();
      m[0] = c; m[2] = -s; m[8] = s; m[10] = c;
      return m;
    },
    rotateZ(a) {
      const c = Math.cos(a), s = Math.sin(a);
      const m = mat4.identity();
      m[0] = c; m[1] = s; m[4] = -s; m[5] = c;
      return m;
    },
    normalMatrix3FromMat4(m) {
      // Inverse transpose of upper-left 3x3
      const a00 = m[0], a01 = m[1], a02 = m[2];
      const a10 = m[4], a11 = m[5], a12 = m[6];
      const a20 = m[8], a21 = m[9], a22 = m[10];

      const b01 = a22 * a11 - a12 * a21;
      const b11 = -a22 * a10 + a12 * a20;
      const b21 = a21 * a10 - a11 * a20;

      let det = a00 * b01 + a01 * b11 + a02 * b21;
      if (!det) det = 1;
      const inv = 1 / det;

      return new Float32Array([
        b01 * inv,
        b11 * inv,
        b21 * inv,
        (-a22 * a01 + a02 * a21) * inv,
        (a22 * a00 - a02 * a20) * inv,
        (-a21 * a00 + a01 * a20) * inv,
        (a12 * a01 - a02 * a11) * inv,
        (-a12 * a00 + a02 * a10) * inv,
        (a11 * a00 - a01 * a10) * inv,
      ]);
    },
  };

  /* ------------------------------------------------------------------------
     Mesh Accumulator Helper
     ------------------------------------------------------------------------ */
  function createMeshBuilder() {
    const positions = [];
    const normals = [];
    const uvs = [];
    const metas = []; // x: ring/depth/material parameter, y: phase/seed
    const indices = [];

    return {
      positions,
      normals,
      uvs,
      metas,
      indices,
      addVertex(pos, norm, u, v, m0 = 0, m1 = 0) {
        const idx = positions.length / 3;
        positions.push(pos[0], pos[1], pos[2]);
        normals.push(norm[0], norm[1], norm[2]);
        uvs.push(u, v);
        metas.push(m0, m1);
        return idx;
      },
      addQuad(a, b, c, d) {
        indices.push(a, b, c, a, c, d);
      },
      buildParametricGrid(uSegs, vSegs, evalFn, metaFn) {
        const baseIndex = positions.length / 3;
        const eps = 0.0025;
        for (let iv = 0; iv <= vSegs; iv++) {
          const v = iv / vSegs;
          for (let iu = 0; iu <= uSegs; iu++) {
            const u = iu / uSegs;
            const p = evalFn(u, v);
            const pu = evalFn(Math.min(1, u + eps), v);
            const pu2 = evalFn(Math.max(0, u - eps), v);
            const pv = evalFn(u, Math.min(1, v + eps));
            const pv2 = evalFn(u, Math.max(0, v - eps));
            const du = vec3.sub(pu, pu2);
            const dv = vec3.sub(pv, pv2);
            let n = vec3.cross(du, dv);
            const len = Math.hypot(n[0], n[1], n[2]);
            n = len > 1e-6 ? [n[0] / len, n[1] / len, n[2] / len] : [0, 1, 0];
            const meta = metaFn ? metaFn(u, v) : [0, 0];
            positions.push(p[0], p[1], p[2]);
            normals.push(n[0], n[1], n[2]);
            uvs.push(u, v);
            metas.push(meta[0], meta[1]);
          }
        }
        const stride = uSegs + 1;
        for (let iv = 0; iv < vSegs; iv++) {
          for (let iu = 0; iu < uSegs; iu++) {
            const a = baseIndex + iv * stride + iu;
            const b = a + 1;
            const c = a + stride + 1;
            const d = a + stride;
            indices.push(a, b, c, a, c, d);
          }
        }
      },
      toGLBuffers(gl) {
        const makeBuf = (data, target, Type) => {
          const buf = gl.createBuffer();
          gl.bindBuffer(target, buf);
          gl.bufferData(target, new Type(data), gl.STATIC_DRAW);
          return buf;
        };
        return {
          pos: makeBuf(positions, gl.ARRAY_BUFFER, Float32Array),
          norm: makeBuf(normals, gl.ARRAY_BUFFER, Float32Array),
          uv: makeBuf(uvs, gl.ARRAY_BUFFER, Float32Array),
          meta: makeBuf(metas, gl.ARRAY_BUFFER, Float32Array),
          idx: makeBuf(indices, gl.ELEMENT_ARRAY_BUFFER, Uint16Array),
          count: indices.length,
        };
      },
    };
  }

  /* ------------------------------------------------------------------------
     Procedural Botanical Geometry
     ------------------------------------------------------------------------ */
  const BLOOM_Y = 0.88;

  // Stem centerline curve so sepals, thorns, and leaves all attach seamlessly
  function stemCenter(t) {
    // t = 0 (top right beneath bloom) -> t = 1 (bottom tip of stem)
    const y = 0.44 - t * 2.95;
    const x = Math.sin(t * Math.PI * 1.15) * 0.055 - Math.sin(t * Math.PI * 2.1) * 0.018;
    const z = Math.cos(t * Math.PI * 1.3) * 0.032 - 0.032;
    return [x, y, z];
  }

  function buildRoseBloomMesh() {
    const rng = createRng(4207);
    const mesh = createMeshBuilder();

    // Inner tight velvet bud swirl + lush rounded cup + plush recurved outer crown
    const totalPetals = 38;
    const goldenAngle = 2.39996323;

    for (let i = 0; i < totalPetals; i++) {
      const t = i / (totalPetals - 1); // 0 = innermost heart, 1 = outermost skirt
      const angle = i * goldenAngle + (rng() - 0.5) * 0.16;
      const seed = rng() * Math.PI * 2;

      // Smooth overlapping angular spans so the bloom looks thick and lush from all 360°
      const arcSpan = 1.38 + Math.pow(t, 0.72) * 0.88 + (rng() - 0.5) * 0.12;

      // Rounded cup base nestled smoothly over the receptacle
      const baseRadius = 0.025 + Math.pow(t, 1.55) * 0.24;
      const baseY = BLOOM_Y - 0.10 - Math.pow(t, 1.15) * 0.27 + (1 - t) * 0.09;

      // Tighter, plumper sculpted rose silhouette matching the reference photo
      const height = 0.44 + Math.sin(t * Math.PI * 0.82) * 0.22 + (rng() - 0.5) * 0.03;
      const maxRadius = 0.10 + Math.pow(t, 0.86) * 0.68 + (rng() - 0.5) * 0.04;

      // Belly curves outward softly before curling gracefully into a velvety lip
      const lipRollStrength = 0.04 + Math.pow(t, 1.18) * 0.21;
      const ruffleAmp = 0.012 + t * 0.026;
      const twist = (rng() - 0.5) * 0.06;

      // High-density smooth mesh for silky rounded petal edges (no blocky corners!)
      const uSegs = 22;
      const vSegs = 16;

      mesh.buildParametricGrid(
        uSegs,
        vSegs,
        (uRaw, v) => {
          const u = uRaw * 2 - 1; // -1 .. +1
          const absU = Math.abs(u);

          // Broad rounded heart/oval petal width profile
          const roundedTop = Math.pow(Math.sin(Math.pow(v, 0.62) * Math.PI * 0.94), 0.72);
          const theta = angle + u * arcSpan * 0.5 * (0.20 + 0.80 * roundedTop) + twist * v;

          // Strong smooth cupping so sides hug inward around the velvet rose globe
          const sideTuck = Math.pow(absU, 1.9) * (0.26 - t * 0.04) * Math.sin(v * Math.PI * 0.88);
          const cupFactor = 1.0 - sideTuck;

          // Rounded vertical profile: plump bowl swelling right above sepals before flaring out
          const bellyR = Math.pow(Math.sin(v * Math.PI * 0.56), 0.72);
          const baseCurve = Math.pow(v, 0.58 + t * 0.14);
          const yCurve = Math.sin(v * Math.PI * (0.58 - t * 0.08));

          // Soft rolled outer lip at the upper third (especially pronounced at center u=0)
          const lipCurve = Math.pow(Math.max(0, v - 0.55) / 0.45, 1.95);
          const centerEnv = 0.40 + 0.60 * Math.pow(Math.cos(u * Math.PI * 0.5), 1.25);
          const radialRoll = lipRollStrength * lipCurve * centerEnv;
          const lipDrop = lipCurve * (0.025 + Math.pow(t, 1.2) * 0.135) * (0.45 + 0.55 * centerEnv);

          // Slight inward curl on innermost heart petals to form the tight swirl
          const innerTuck = (1 - t) * (1 - t) * Math.pow(v, 1.8) * 0.09;

          // Gentle organic petal waves catching bright scarlet rim glints
          const ruffle =
            Math.sin(u * Math.PI * 2.0 + seed) * ruffleAmp * v * v * (0.35 + 0.65 * Math.cos(u * Math.PI * 0.5)) +
            Math.cos(u * Math.PI * 3.4 - seed * 0.8) * ruffleAmp * 0.36 * Math.pow(v, 2.2);

          // Soft rounded top corner droop so petals never form sharp square flaps
          const cornerRound = Math.pow(absU, 2.6) * Math.pow(v, 1.8) * (0.055 + t * 0.055);

          const r =
            (baseRadius + (maxRadius - baseRadius) * (0.38 * baseCurve + 0.62 * bellyR)) * cupFactor +
            radialRoll -
            innerTuck +
            ruffle;

          const y =
            baseY +
            height * yCurve -
            lipDrop -
            cornerRound +
            Math.exp(-u * u * 4.5) * Math.pow(v, 2.1) * 0.032 +
            Math.sin(u * Math.PI * 1.4 + seed) * ruffleAmp * 0.65 * Math.pow(v, 1.5);

          return [Math.cos(theta) * r, y, Math.sin(theta) * r];
        },
        (uRaw, v) => {
          return [t, seed * 0.159 + v * 0.001 * uRaw];
        }
      );
    }

    // Lush tight crimson heart swirl cap so top-down 360° view has zero center hole
    mesh.buildParametricGrid(
      14,
      8,
      (uRaw, v) => {
        const theta = uRaw * Math.PI * 2;
        const r = Math.sin(v * Math.PI * 0.5) * 0.11;
        const y = BLOOM_Y + 0.24 + Math.cos(v * Math.PI * 0.5) * 0.14;
        return [Math.cos(theta) * r, y, Math.sin(theta) * r];
      },
      () => [0.06, 0.2]
    );

    return mesh;
  }

  function buildBotanicalMesh() {
    const rng = createRng(9123);
    const mesh = createMeshBuilder();
    // meta.x encodes material ID:
    //   0.0 = green stem
    //   1.0 = red-flushed receptacle & curved sepals (warm glowing red underneath rose!)
    //   2.0 = rose leaflets (rich emerald + warm red/amber bounce rim glow)
    //   3.0 = thorns (dark glossy crimson-brown)

    // --- 1. Swollen Receptacle (hypanthium) beneath the bloom ---
    const recTop = BLOOM_Y - 0.34;
    const recBot = 0.38;
    mesh.buildParametricGrid(
      16,
      10,
      (u, v) => {
        const theta = u * Math.PI * 2;
        const y = recBot + v * (recTop - recBot);
        // Classic goblet / teardrop bulb profile
        const r = 0.048 + Math.pow(Math.sin(v * Math.PI * 0.78), 0.75) * 0.165 + Math.pow(v, 2.2) * 0.075;
        return [Math.cos(theta) * r, y, Math.sin(theta) * r];
      },
      (u, v) => [1.0, v * 0.45] // lower green-olive blending upward into warm crimson
    );

    // --- 2. Five graceful drooping pointed sepals ---
    const sepalCount = 5;
    for (let i = 0; i < sepalCount; i++) {
      const baseAngle = (i / sepalCount) * Math.PI * 2 + 0.35 + (rng() - 0.5) * 0.2;
      const length = 0.72 + (rng() - 0.5) * 0.14;
      const width = 0.13 + (rng() - 0.5) * 0.025;
      const droop = 0.26 + rng() * 0.16;
      const curl = (rng() - 0.5) * 0.24;

      mesh.buildParametricGrid(
        8,
        14,
        (uRaw, v) => {
          const u = uRaw * 2 - 1;
          const w = width * Math.pow(1 - v, 0.98) * (0.72 + 0.52 * Math.sin(v * Math.PI * 0.75));
          const theta = baseAngle + curl * v * v;
          const r = 0.14 + v * length * 0.95 - Math.pow(v, 2.5) * 0.07;
          // Sweeping downward flare beneath the bloom
          const y = recTop - 0.02 - Math.pow(v, 1.32) * droop + Math.sin(v * Math.PI) * 0.045;
          const cupY = -Math.abs(u) * 0.02 * (1 - v);

          const dx = Math.cos(theta);
          const dz = Math.sin(theta);
          const tx = -dz;
          const tz = dx;
          return [
            dx * r + tx * u * w,
            y + cupY,
            dz * r + tz * u * w,
          ];
        },
        (u, v) => [1.0, 0.40 + v * 0.60]
      );
    }

    // --- 3. Gently S-curved organic stem ---
    const stemSegs = 34;
    const radSegs = 14;
    mesh.buildParametricGrid(
      radSegs,
      stemSegs,
      (u, v) => {
        const theta = u * Math.PI * 2;
        const c = stemCenter(v);
        const r = 0.046 * (1 - v * 0.18) + Math.exp(-v * 14) * 0.012;
        return [c[0] + Math.cos(theta) * r, c[1], c[2] + Math.sin(theta) * r];
      },
      (u, v) => [0.0, v]
    );

    // --- 4. Sharp curved rose thorns staggered around 360° ---
    const thornDefs = [
      { t: 0.14, ang: 0.55 },
      { t: 0.28, ang: 3.15 },
      { t: 0.43, ang: 1.65 },
      { t: 0.56, ang: 4.95 },
      { t: 0.72, ang: 2.55 },
      { t: 0.85, ang: 5.75 },
    ];
    for (const th of thornDefs) {
      const c = stemCenter(th.t);
      const dx = Math.cos(th.ang);
      const dz = Math.sin(th.ang);
      const tx = -dz;
      const tz = dx;
      const stemR = 0.04;
      mesh.buildParametricGrid(
        8,
        6,
        (u, v) => {
          const phi = u * Math.PI * 2;
          const r = 0.021 * Math.pow(1 - v, 1.15);
          const out = stemR * 0.8 + v * 0.11;
          const drop = -Math.pow(v, 1.65) * 0.055;
          const ox = Math.cos(phi) * r;
          const oy = Math.sin(phi) * r * (1.25 - 0.35 * v);
          return [
            c[0] + dx * out + tx * ox,
            c[1] + drop + oy,
            c[2] + dz * out + tz * ox,
          ];
        },
        (u, v) => [3.0, v]
      );
    }

    // --- 5. Compound Rose Leaves arranged around full 360° ---
    function addLeaflet(origin, dirAngle, pitchAngle, rollAngle, length, width, droop, seed) {
      const ca = Math.cos(dirAngle), sa = Math.sin(dirAngle);
      const cp = Math.cos(pitchAngle), sp = Math.sin(pitchAngle);
      const cr = Math.cos(rollAngle), sr = Math.sin(rollAngle);

      // Forward direction along leaflet axis
      const fwd = [ca * cp, sp, sa * cp];
      // Right vector perpendicular to forward in XZ plane
      const right0 = [-sa, 0, ca];
      const up0 = vec3.normalize(vec3.cross(right0, fwd));
      // Apply organic roll twist
      const right = [
        right0[0] * cr + up0[0] * sr,
        right0[1] * cr + up0[1] * sr,
        right0[2] * cr + up0[2] * sr,
      ];
      const up = [
        up0[0] * cr - right0[0] * sr,
        up0[1] * cr - right0[1] * sr,
        up0[2] * cr - right0[2] * sr,
      ];

      mesh.buildParametricGrid(
        10,
        12,
        (uRaw, v) => {
          const u = uRaw * 2 - 1;
          const absU = Math.abs(u);

          // Lush rounded ovate rose leaflet silhouette (fuller belly, softer tip)
          let env = Math.sin(Math.pow(v, 0.72) * Math.PI);
          env = Math.pow(Math.max(0, env), 0.66);
          const serration = 1 + 0.032 * Math.sin(v * Math.PI * 10) * Math.sin(v * Math.PI);
          const w = width * env * serration;

          const along = v * length;
          // Graceful downward arching droop + subtle V-crease along midrib + slight edge wave
          const archY = Math.sin(v * Math.PI * 0.80) * 0.11 - Math.pow(v, 1.65) * droop;
          const midribFold = absU * 0.042 * env;
          const edgeWave = Math.sin(v * Math.PI * 2.3 + seed) * 0.022 * absU;

          return [
            origin[0] + fwd[0] * along + right[0] * (u * w) + up[0] * (archY + midribFold + edgeWave),
            origin[1] + fwd[1] * along + right[1] * (u * w) + up[1] * (archY + midribFold + edgeWave),
            origin[2] + fwd[2] * along + right[2] * (u * w) + up[2] * (archY + midribFold + edgeWave),
          ];
        },
        (u, v) => [2.0, seed + v * 0.01]
      );
    }

    function addPetiole(start, end, radiusStart, radiusEnd) {
      const axis = vec3.sub(end, start);
      const len = Math.hypot(axis[0], axis[1], axis[2]) || 1;
      const fwd = [axis[0] / len, axis[1] / len, axis[2] / len];
      const worldUp = Math.abs(fwd[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
      const side = vec3.normalize(vec3.cross(fwd, worldUp));
      const up = vec3.cross(side, fwd);

      mesh.buildParametricGrid(
        6,
        6,
        (u, v) => {
          const theta = u * Math.PI * 2;
          const r = radiusStart + (radiusEnd - radiusStart) * v;
          const sag = -Math.sin(v * Math.PI) * 0.032;
          const cx = start[0] + axis[0] * v;
          const cy = start[1] + axis[1] * v + sag;
          const cz = start[2] + axis[2] * v;
          return [
            cx + (side[0] * Math.cos(theta) + up[0] * Math.sin(theta)) * r,
            cy + (side[1] * Math.cos(theta) + up[1] * Math.sin(theta)) * r,
            cz + (side[2] * Math.cos(theta) + up[2] * Math.sin(theta)) * r,
          ];
        },
        (u, v) => [0.0, 0.25 + v * 0.3]
      );
    }

    function addLeafCluster(t, azimuth, scale, pitch, droop) {
      const base = stemCenter(t);
      const petLen = 0.30 * scale;
      const dx = Math.cos(azimuth);
      const dz = Math.sin(azimuth);
      const joint = [
        base[0] + dx * petLen,
        base[1] + Math.sin(pitch) * petLen * 0.65,
        base[2] + dz * petLen,
      ];
      addPetiole(base, joint, 0.021 * scale, 0.012 * scale);

      // Large terminal leaflet
      addLeaflet(joint, azimuth, pitch * 0.65, (rng() - 0.5) * 0.22, 0.72 * scale, 0.29 * scale, droop * scale, rng());

      // Two flanking lateral leaflets radiating gracefully for rich 360° silhouette
      const sideBase = [
        base[0] + dx * petLen * 0.68,
        base[1] + Math.sin(pitch) * petLen * 0.48,
        base[2] + dz * petLen * 0.68,
      ];
      addLeaflet(
        sideBase,
        azimuth + 1.12,
        pitch * 0.5 - 0.08,
        0.22 + (rng() - 0.5) * 0.16,
        0.54 * scale,
        0.22 * scale,
        droop * 0.85 * scale,
        rng()
      );
      addLeaflet(
        sideBase,
        azimuth - 1.12,
        pitch * 0.5 - 0.08,
        -0.22 + (rng() - 0.5) * 0.16,
        0.54 * scale,
        0.22 * scale,
        droop * 0.85 * scale,
        rng()
      );
    }

    // Staggered 360° leaf tiers kept cleanly above the bottom dock for dramatic void framing
    addLeafCluster(0.32, 2.75, 0.96, 0.24, 0.30);  // upper-left glowing leaf
    addLeafCluster(0.36, 0.45, 0.88, 0.20, 0.28);  // upper-right warm-lit leaf
    addLeafCluster(0.49, 4.95, 0.86, 0.10, 0.34);  // back-left / rear leaf for full 360°
    addLeafCluster(0.54, 1.65, 0.92, -0.02, 0.38); // lower-front emerald drooping leaf
    addLeafCluster(0.62, 3.65, 0.84, -0.10, 0.40); // lower-left deep drooping leaf

    return mesh;
  }

  function buildSinglePetalMesh() {
    const mesh = createMeshBuilder();
    mesh.buildParametricGrid(
      9,
      9,
      (uRaw, v) => {
        const u = uRaw * 2 - 1;
        const w = Math.sin(Math.pow(v, 0.62) * Math.PI * 0.92) * 0.14;
        const len = 0.26;
        const cup = (u * u * 0.04 + Math.sin(v * Math.PI) * 0.035);
        const ripple = Math.sin(u * Math.PI * 2.0) * 0.009 * v;
        return [u * w, (v - 0.5) * len, cup + ripple];
      },
      (u, v) => [0.82, v * 0.1]
    );
    return mesh;
  }

  /* ------------------------------------------------------------------------
     GLSL Shaders
     ------------------------------------------------------------------------ */
  const ROSE_VERT = `
    attribute vec3 aPos;
    attribute vec3 aNorm;
    attribute vec2 aUv;
    attribute vec2 aMeta;

    uniform mat4 uModel;
    uniform mat4 uVP;
    uniform mat3 uNormalMat;
    uniform float uTime;
    uniform float uPulseAmp;

    varying vec3 vWorldPos;
    varying vec3 vNorm;
    varying vec2 vUv;
    varying vec2 vMeta;

    void main() {
      vec3 pos = aPos;

      // Subtle living 360° breathing wave across outer petals
      if (uPulseAmp > 0.0001) {
        float angle = atan(pos.z, pos.x);
        float t = aMeta.x;
        float wave = sin(uTime * 1.45 - t * 3.8 + angle * 1.0) * uPulseAmp * aUv.y * (0.25 + 0.75 * t);
        float radLen = length(pos.xz) + 0.0001;
        pos.xz += (pos.xz / radLen) * wave;
        pos.y += sin(uTime * 1.15 + aMeta.y * 6.2831) * uPulseAmp * 0.4 * aUv.y;
      }

      vec4 worldPos = uModel * vec4(pos, 1.0);
      vWorldPos = worldPos.xyz;
      vNorm = normalize(uNormalMat * aNorm);
      vUv = aUv;
      vMeta = aMeta;

      gl_Position = uVP * worldPos;
    }
  `;

  const ROSE_FRAG = `
    precision mediump float;

    varying vec3 vWorldPos;
    varying vec3 vNorm;
    varying vec2 vUv;
    varying vec2 vMeta;

    uniform vec3 uCamPos;
    uniform vec3 uSparkLightPos;
    uniform vec3 uSparkLightColor;
    uniform float uTime;

    float hash(vec2 p) {
      return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
    }

    void main() {
      vec3 N = normalize(vNorm);
      if (!gl_FrontFacing) N = -N;

      vec3 V = normalize(uCamPos - vWorldPos);
      float u = vUv.x * 2.0 - 1.0;
      float v = vUv.y;
      float t = vMeta.x; // 0 = inner core, 1 = outer skirt

      // Delicate radiating petal veins + velvety micro-grain
      float veinWave = sin((u / (0.35 + v * 0.75)) * 28.0 + vMeta.y * 12.0) * 0.5 + 0.5;
      float vein = pow(veinWave, 3.0) * (1.0 - v * 0.25) * 0.08;
      float grain = (hash(floor(vUv * 220.0)) - 0.5) * 0.035;

      // Ambient occlusion deep inside rose core & petal bases
      float coreAO = mix(0.18, 1.0, smoothstep(0.0, 0.55, t));
      float baseAO = mix(0.14, 1.0, smoothstep(0.0, 0.72, v));
      float ao = coreAO * baseAO;

      // Ultra-saturated glowing crimson velvet palette matching the screenshot
      vec3 deepRuby   = vec3(0.09, 0.000, 0.002);
      vec3 bloodRed   = vec3(0.68, 0.003, 0.006);
      vec3 crimson    = vec3(1.00, 0.014, 0.008);
      vec3 hotLip     = vec3(1.00, 0.22, 0.14);

      vec3 baseColor = mix(deepRuby, bloodRed, smoothstep(0.06, 0.65, v * 0.78 + t * 0.38));
      baseColor = mix(baseColor, crimson, smoothstep(0.36, 0.94, v) * (0.48 + 0.52 * t));
      baseColor += vein * vec3(0.34, 0.01, 0.01) + grain * vec3(0.14, 0.008, 0.008);

      // High-contrast dramatic studio key + soft side fill + warm rim + moving sparkle comet
      vec3 L1 = normalize(vec3(0.28, 0.93, 0.32));
      vec3 L2 = normalize(vec3(-0.78, 0.42, -0.46));
      vec3 L3 = normalize(vec3(0.12, 0.22, -0.95));

      float diff1 = max(dot(N, L1), 0.0);
      float diff2 = max(dot(N, L2), 0.0);
      float diff3 = max(dot(N, L3), 0.0);

      // Wrapped subsurface scattering for incandescent backlit crimson petals
      float wrap1 = max((dot(N, L1) + 0.48) / 1.48, 0.0);
      float sss = pow(max(dot(V, -L1), 0.0), 2.2) * (0.28 + 0.72 * v);

      // Glossy satin-velvet specular sheen gleaming on curved upper petal ridges
      vec3 H1 = normalize(L1 + V);
      float spec = pow(max(dot(N, H1), 0.0), 30.0) * (0.20 + 0.80 * v) * (0.45 + 0.55 * t);
      float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.6);

      // Dynamic orbiting sparkle comet light
      vec3 toSpark = uSparkLightPos - vWorldPos;
      float sDist = length(toSpark);
      vec3 sDir = toSpark / max(sDist, 0.001);
      float sAtten = 1.0 / (1.0 + sDist * sDist * 1.15);
      float sDiff = max(dot(N, sDir), 0.0);

      vec3 color = baseColor * (0.10 + ao * (0.34 + diff1 * 1.25 + diff2 * 0.42 + diff3 * 0.32));
      color += vec3(0.95, 0.018, 0.012) * wrap1 * sss * 0.52 * ao;
      color += hotLip * spec * 0.88;
      color += vec3(1.0, 0.065, 0.028) * fresnel * (0.34 + 0.56 * v) * ao;
      color += vec3(1.0, 0.08, 0.03) * smoothstep(0.78, 1.0, v) * 0.34 * (0.35 + 0.65 * t);
      color += uSparkLightColor * vec3(1.0, 0.38, 0.36) * sDiff * sAtten * 0.58;

      // Subtle glowing inner heart warmth
      float innerEmissive = smoothstep(0.28, 0.0, t) * 0.05;
      color += vec3(0.95, 0.01, 0.01) * innerEmissive;

      // Rich high-contrast filmic curve keeping reds ultra-saturated and fiery
      color = color / (color + vec3(0.55));
      color = pow(color, vec3(1.18, 1.38, 1.42)) * 1.22;
      gl_FragColor = vec4(clamp(color, 0.0, 1.0), 1.0);
    }
  `;

  const BOTANICAL_VERT = `
    attribute vec3 aPos;
    attribute vec3 aNorm;
    attribute vec2 aUv;
    attribute vec2 aMeta;

    uniform mat4 uModel;
    uniform mat4 uVP;
    uniform mat3 uNormalMat;

    varying vec3 vWorldPos;
    varying vec3 vNorm;
    varying vec2 vUv;
    varying vec2 vMeta;

    void main() {
      vec4 worldPos = uModel * vec4(aPos, 1.0);
      vWorldPos = worldPos.xyz;
      vNorm = normalize(uNormalMat * aNorm);
      vUv = aUv;
      vMeta = aMeta;
      gl_Position = uVP * worldPos;
    }
  `;

  const BOTANICAL_FRAG = `
    precision mediump float;

    varying vec3 vWorldPos;
    varying vec3 vNorm;
    varying vec2 vUv;
    varying vec2 vMeta;

    uniform vec3 uCamPos;
    uniform vec3 uSparkLightPos;
    uniform vec3 uSparkLightColor;

    void main() {
      vec3 N = normalize(vNorm);
      if (!gl_FrontFacing) N = -N;

      vec3 V = normalize(uCamPos - vWorldPos);
      float matId = vMeta.x;
      float param = vMeta.y;

      // Key & bloom bounce light from above the leaves/stem
      vec3 LTop = normalize(vec3(0.18, 0.96, 0.25));
      vec3 LSide = normalize(vec3(-0.82, 0.32, 0.45));
      vec3 LBack = normalize(vec3(0.35, 0.38, -0.86));

      float diffTop = max(dot(N, LTop), 0.0);
      float diffSide = max(dot(N, LSide), 0.0);
      float diffBack = max(dot(N, LBack), 0.0);
      float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.5);

      // Orbiting sparkle comet light glinting dynamically off stem & leaves
      vec3 toSpark = uSparkLightPos - vWorldPos;
      float sDist = length(toSpark);
      vec3 sDir = toSpark / max(sDist, 0.001);
      float sAtten = 1.0 / (1.0 + sDist * sDist * 1.1);
      float sDiff = max(dot(N, sDir), 0.0);
      vec3 sH = normalize(sDir + V);
      float sSpec = pow(max(dot(N, sH), 0.0), 18.0) * sAtten;

      vec3 color;

      if (matId < 0.5) {
        // STEM: deep dark emerald-green below, warmed ruby-red right beneath the glowing bloom
        float rib = sin(vUv.x * 38.0) * 0.035;
        vec3 deepGreen = vec3(0.025, 0.14, 0.02) + rib;
        vec3 warmStemRed = vec3(0.68, 0.025, 0.015);
        float topBlend = exp(-param * 7.2);
        vec3 base = mix(deepGreen, warmStemRed, topBlend * 0.90);
        color = base * (0.20 + diffTop * 0.58 + diffSide * 0.62 + diffBack * 0.32);
        color += vec3(1.0, 0.14, 0.08) * fresnel * (0.14 + topBlend * 0.52);
        color += vec3(0.28, 0.58, 0.14) * fresnel * 0.16 * (1.0 - topBlend);
      } else if (matId < 1.5) {
        // RECEPTACLE & SEPALS: fiery glowing crimson-red sepals flaring underneath the rose
        vec3 darkOlive = vec3(0.16, 0.05, 0.012);
        vec3 glowingRed = vec3(0.96, 0.025, 0.015);
        vec3 base = mix(darkOlive, glowingRed, smoothstep(0.10, 0.68, param));
        color = base * (0.22 + diffTop * 1.15 + diffSide * 0.52 + diffBack * 0.38);
        color += vec3(1.0, 0.14, 0.06) * fresnel * 0.62;
        color += vec3(1.0, 0.08, 0.02) * param * 0.28;
      } else if (matId < 2.5) {
        // LEAVES: lush deep forest-emerald green centers with warm copper-red rim glow
        float u = vUv.x * 2.0 - 1.0;
        float v = vUv.y;
        float midrib = exp(-u * u * 70.0) * (1.0 - v * 0.35);
        float lateral = pow(sin((v * 9.0 - abs(u) * 3.8) * 3.14159) * 0.5 + 0.5, 4.0) * 0.05;

        vec3 deepEmerald = vec3(0.008, 0.11, 0.014);
        vec3 richLeaf    = vec3(0.025, 0.24, 0.028);
        vec3 warmAmber   = vec3(0.86, 0.24, 0.075);
        vec3 roseBounce  = vec3(0.76, 0.08, 0.035);

        vec3 base = mix(deepEmerald, richLeaf, smoothstep(0.08, 0.92, v * 0.55 + abs(u) * 0.45));
        base += vec3(0.02, 0.09, 0.012) * (midrib * 0.72 + lateral);

        // Concentrate warm glow toward grazing rims, tips & outer edges so leaf cores stay rich green
        float edgeMask = smoothstep(0.42, 0.98, abs(u)) * 0.75 + smoothstep(0.68, 1.0, v) * 0.48;
        float upperHint = smoothstep(0.25, 0.95, N.y) * smoothstep(-1.45, -0.35, vWorldPos.y);

        color = base * (0.24 + diffTop * 0.95 + diffSide * 0.65 + diffBack * 0.35);
        color += mix(roseBounce, warmAmber, smoothstep(0.35, 0.98, abs(u))) * upperHint * edgeMask * 0.46;
        color += warmAmber * fresnel * (0.28 + edgeMask * 0.36);

        // Crisp subtle emerald-gold leaf sheen
        vec3 H = normalize(LTop + V);
        color += vec3(0.72, 0.42, 0.22) * pow(max(dot(N, H), 0.0), 22.0) * 0.18;
      } else {
        // THORNS: dark crimson-brown tips
        vec3 base = mix(vec3(0.12, 0.08, 0.03), vec3(0.65, 0.06, 0.04), param);
        color = base * (0.24 + diffTop * 0.72 + diffSide * 0.55);
        color += vec3(1.0, 0.28, 0.18) * fresnel * 0.35;
      }

      // Add moving sparkle ribbon reflection across leaves/stem/sepals
      color += uSparkLightColor * sDiff * sAtten * 0.72;
      color += vec3(1.0, 0.68, 0.72) * sSpec * 0.46;

      // Filmic rich contrast curve
      color = color / (color + vec3(0.58));
      color = pow(color, vec3(1.18)) * 1.16;
      gl_FragColor = vec4(clamp(color, 0.0, 1.0), 1.0);
    }
  `;

  // Depth-sorted 3D Additive Point Sprite shader (sharp 4-point sparkles + soft bokeh embers)
  const PARTICLE_VERT = `
    attribute vec3 aPos;
    attribute vec4 aColor;   // rgb + alpha
    attribute float aSize;
    attribute float aType;   // 0 = soft bokeh orb, 1 = 4-point star sparkle

    uniform mat4 uVP;
    uniform float uDpr;

    varying vec4 vColor;
    varying float vType;

    void main() {
      vec4 clip = uVP * vec4(aPos, 1.0);
      gl_Position = clip;
      float dist = max(clip.w, 0.6);
      gl_PointSize = clamp((aSize * uDpr * 420.0) / dist, 1.5, 96.0);
      vColor = aColor;
      vType = aType;
    }
  `;

  const PARTICLE_FRAG = `
    precision mediump float;

    varying vec4 vColor;
    varying float vType;

    void main() {
      vec2 p = gl_PointCoord * 2.0 - 1.0;
      float d = length(p);
      if (d > 1.0) discard;

      float alpha = 0.0;
      if (vType < 0.5) {
        // Soft luminous bokeh dust orb
        float core = exp(-d * d * 5.2);
        float halo = pow(max(0.0, 1.0 - d), 2.4) * 0.55;
        alpha = core * 0.72 + halo;
      } else {
        // Razor-sharp 4-point fairy-dust star flare
        float starX = exp(-abs(p.y) * 14.0) * exp(-abs(p.x) * 2.6);
        float starY = exp(-abs(p.x) * 14.0) * exp(-abs(p.y) * 2.6);
        float core = exp(-d * d * 12.0);
        float glow = exp(-d * d * 3.2) * 0.35;
        alpha = min(1.35, core * 1.15 + (starX + starY) * 0.85 + glow);
      }

      gl_FragColor = vec4(vColor.rgb * alpha, vColor.a * alpha);
    }
  `;

  function compileShader(gl, type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      console.error('Shader compile error:', gl.getShaderInfoLog(shader));
      gl.deleteShader(shader);
      return null;
    }
    return shader;
  }

  function createProgram(gl, vsSrc, fsSrc) {
    const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
    if (!vs || !fs) return null;
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      console.error('Program link error:', gl.getProgramInfoLog(prog));
      return null;
    }
    return prog;
  }

  /* ------------------------------------------------------------------------
     WebGL Setup
     ------------------------------------------------------------------------ */
  const glCanvas = document.getElementById('gl-canvas');
  const fxCanvas = document.getElementById('fx-canvas');
  const fallbackMsg = document.getElementById('fallback-msg');

  const gl = glCanvas.getContext('webgl', {
    alpha: true,
    antialias: true,
    premultipliedAlpha: true,
    powerPreference: 'high-performance',
  }) || glCanvas.getContext('experimental-webgl', { alpha: true, antialias: true });

  if (!gl) {
    fallbackMsg.hidden = false;
    return;
  }

  glCanvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
  });

  const fxCtx = fxCanvas.getContext('2d');

  const roseProg = createProgram(gl, ROSE_VERT, ROSE_FRAG);
  const botProg = createProgram(gl, BOTANICAL_VERT, BOTANICAL_FRAG);
  const partProg = createProgram(gl, PARTICLE_VERT, PARTICLE_FRAG);

  if (!roseProg || !botProg || !partProg) {
    fallbackMsg.hidden = false;
    return;
  }

  function getMeshLocations(prog) {
    return {
      aPos: gl.getAttribLocation(prog, 'aPos'),
      aNorm: gl.getAttribLocation(prog, 'aNorm'),
      aUv: gl.getAttribLocation(prog, 'aUv'),
      aMeta: gl.getAttribLocation(prog, 'aMeta'),
      uModel: gl.getUniformLocation(prog, 'uModel'),
      uVP: gl.getUniformLocation(prog, 'uVP'),
      uNormalMat: gl.getUniformLocation(prog, 'uNormalMat'),
      uCamPos: gl.getUniformLocation(prog, 'uCamPos'),
      uSparkLightPos: gl.getUniformLocation(prog, 'uSparkLightPos'),
      uSparkLightColor: gl.getUniformLocation(prog, 'uSparkLightColor'),
      uTime: gl.getUniformLocation(prog, 'uTime'),
      uPulseAmp: gl.getUniformLocation(prog, 'uPulseAmp'),
    };
  }

  const roseLoc = getMeshLocations(roseProg);
  const botLoc = getMeshLocations(botProg);
  const partLoc = {
    aPos: gl.getAttribLocation(partProg, 'aPos'),
    aColor: gl.getAttribLocation(partProg, 'aColor'),
    aSize: gl.getAttribLocation(partProg, 'aSize'),
    aType: gl.getAttribLocation(partProg, 'aType'),
    uVP: gl.getUniformLocation(partProg, 'uVP'),
    uDpr: gl.getUniformLocation(partProg, 'uDpr'),
  };

  // Build GPU buffers
  const roseBuffers = buildRoseBloomMesh().toGLBuffers(gl);
  const botBuffers = buildBotanicalMesh().toGLBuffers(gl);
  const petalBuffers = buildSinglePetalMesh().toGLBuffers(gl);

  function bindMeshBuffers(buffers, loc) {
    gl.bindBuffer(gl.ARRAY_BUFFER, buffers.pos);
    gl.enableVertexAttribArray(loc.aPos);
    gl.vertexAttribPointer(loc.aPos, 3, gl.FLOAT, false, 0, 0);

    gl.bindBuffer(gl.ARRAY_BUFFER, buffers.norm);
    gl.enableVertexAttribArray(loc.aNorm);
    gl.vertexAttribPointer(loc.aNorm, 3, gl.FLOAT, false, 0, 0);

    gl.bindBuffer(gl.ARRAY_BUFFER, buffers.uv);
    gl.enableVertexAttribArray(loc.aUv);
    gl.vertexAttribPointer(loc.aUv, 2, gl.FLOAT, false, 0, 0);

    gl.bindBuffer(gl.ARRAY_BUFFER, buffers.meta);
    gl.enableVertexAttribArray(loc.aMeta);
    gl.vertexAttribPointer(loc.aMeta, 2, gl.FLOAT, false, 0, 0);

    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buffers.idx);
  }

  /* ------------------------------------------------------------------------
     360° Dynamic Particle Systems (Sparkle Ribbon + Bokeh Embers + Petals)
     ------------------------------------------------------------------------ */
  const rngFx = createRng(2026);

  // 1) Floating ambient red/amber bokeh embers orbiting in 360° sphere
  const EMBER_COUNT = 165;
  const embers = [];
  for (let i = 0; i < EMBER_COUNT; i++) {
    const isStar = rngFx() < 0.22;
    embers.push({
      radius: 1.45 + rngFx() * 4.4,
      angle: rngFx() * Math.PI * 2,
      yBase: (rngFx() - 0.5) * 5.2 - 0.2,
      orbitSpeed: (0.04 + rngFx() * 0.14) * (rngFx() < 0.5 ? 1 : -1),
      bobSpeed: 0.4 + rngFx() * 1.1,
      bobAmp: 0.12 + rngFx() * 0.35,
      phase: rngFx() * Math.PI * 2,
      size: isStar ? 0.09 + rngFx() * 0.11 : 0.055 + rngFx() * 0.16,
      type: isStar ? 1.0 : 0.0,
      color: rngFx() < 0.72
        ? [1.0, 0.16 + rngFx() * 0.18, 0.10 + rngFx() * 0.08]   // glowing crimson-amber
        : [1.0, 0.52 + rngFx() * 0.3, 0.45 + rngFx() * 0.35],   // blush star dust
    });
  }

  // 2) Graceful 360° swirling sparkle ribbon (sweeping crimson-and-diamond fairy dust!)
  const RIBBON_COUNT = 340;
  const ribbonSeeds = [];
  for (let i = 0; i < RIBBON_COUNT; i++) {
    const u = i / (RIBBON_COUNT - 1); // 0 = bright comet head, 1 = delicate fading tail
    ribbonSeeds.push({
      lag: u * 4.4,                       // wraps sweeping > 250° around the rose in 3D
      u,
      radialOffset: (rngFx() - 0.5) * (0.14 + u * 0.24),
      yOffset: (rngFx() - 0.5) * (0.11 + u * 0.20),
      twinkleSpeed: 2.6 + rngFx() * 5.0,
      twinklePhase: rngFx() * Math.PI * 2,
      isStar: rngFx() < (0.62 - u * 0.20) ? 1.0 : 0.0,
      baseSize: (rngFx() < 0.22 ? 0.16 : 0.085) + (1 - u) * 0.075,
    });
  }

  // Total dynamic WebGL particles buffer
  const MAX_PARTICLES = EMBER_COUNT + RIBBON_COUNT + 4; // +4 bright comet core flares
  const pPosData = new Float32Array(MAX_PARTICLES * 3);
  const pColData = new Float32Array(MAX_PARTICLES * 4);
  const pSizeData = new Float32Array(MAX_PARTICLES);
  const pTypeData = new Float32Array(MAX_PARTICLES);

  const pPosBuf = gl.createBuffer();
  const pColBuf = gl.createBuffer();
  const pSizeBuf = gl.createBuffer();
  const pTypeBuf = gl.createBuffer();

  // 3) Optional 360° tumbling fallen crimson petals
  const floatingPetals = [];
  for (let i = 0; i < 9; i++) {
    floatingPetals.push({
      radius: 1.55 + rngFx() * 1.4,
      angle: (i / 9) * Math.PI * 2 + rngFx() * 0.35,
      orbitSpeed: 0.18 + rngFx() * 0.16,
      yBase: -1.45 + rngFx() * 2.55,
      bobAmp: 0.28 + rngFx() * 0.32,
      bobSpeed: 0.45 + rngFx() * 0.55,
      rx: rngFx() * Math.PI * 2,
      ry: rngFx() * Math.PI * 2,
      rz: rngFx() * Math.PI * 2,
      vrx: (rngFx() * 0.9 + 0.35) * (rngFx() < 0.5 ? 1 : -1),
      vry: (rngFx() * 1.1 + 0.45) * (rngFx() < 0.5 ? 1 : -1),
      vrz: (rngFx() * 0.7 + 0.25) * (rngFx() < 0.5 ? 1 : -1),
      scale: 0.72 + rngFx() * 0.55,
      phase: rngFx() * Math.PI * 2,
    });
  }

  // Exact parametric path of the 360° sparkle comet spiraling around the rose
  function ribbonPoint(theta) {
    const r = 1.12 + Math.sin(theta * 0.8 + 0.3) * 0.32;
    const y = -0.18 + Math.sin(theta * 1.15 + 0.4) * 0.42 + Math.cos(theta * 0.5) * 0.14;
    return [Math.cos(theta) * r, y, Math.sin(theta) * r];
  }

  /* ------------------------------------------------------------------------
     Interactive 2D Canvas Mouse / Touch Sparkle Fairy-Dust Trail
     ------------------------------------------------------------------------ */
  const cursorSparks = [];
  let pointerX = -999;
  let pointerY = -999;
  let lastPointerX = -999;
  let lastPointerY = -999;

  function spawnCursorSparks(x, y, dx, dy) {
    const speed = Math.hypot(dx, dy);
    const count = Math.min(8, Math.max(2, Math.floor(speed * 0.35) + 1));
    for (let i = 0; i < count; i++) {
      const f = i / count;
      const spread = 6 + Math.min(18, speed * 0.25);
      const isStar = Math.random() < 0.55;
      const tint = Math.random();
      let color;
      if (tint < 0.38) color = '#ffffff';
      else if (tint < 0.72) color = '#ff98b2';
      else color = '#ff2c42';

      cursorSparks.push({
        x: x - dx * f + (Math.random() - 0.5) * spread,
        y: y - dy * f + (Math.random() - 0.5) * spread,
        vx: (Math.random() - 0.5) * 0.7 - dx * 0.04,
        vy: (Math.random() - 0.5) * 0.7 - 0.28 - dy * 0.04,
        life: 0,
        maxLife: 0.48 + Math.random() * 0.72,
        size: isStar ? 2.6 + Math.random() * 5.2 : 1.0 + Math.random() * 2.4,
        isStar,
        color,
        twinkle: Math.random() * Math.PI * 2,
      });
    }
    if (cursorSparks.length > 360) {
      cursorSparks.splice(0, cursorSparks.length - 360);
    }
  }

  function drawFourPointStar(ctx, x, y, r, alpha, color) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x, y);

    // Soft glowing bloom behind the star
    const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 1.35);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(0.28, color);
    grad.addColorStop(1, 'rgba(255, 20, 48, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.35, 0, Math.PI * 2);
    ctx.fill();

    // Crisp 4-point flare spikes
    ctx.fillStyle = '#fff5f7';
    ctx.beginPath();
    const inner = r * 0.16;
    ctx.moveTo(0, -r * 1.35);
    ctx.quadraticCurveTo(inner, -inner, r * 1.35, 0);
    ctx.quadraticCurveTo(inner, inner, 0, r * 1.35);
    ctx.quadraticCurveTo(-inner, inner, -r * 1.35, 0);
    ctx.quadraticCurveTo(-inner, -inner, 0, -r * 1.35);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  }

  function updateAndDrawCursorTrail(dt) {
    const w = fxCanvas.clientWidth;
    const h = fxCanvas.clientHeight;
    fxCtx.clearRect(0, 0, w, h);
    fxCtx.globalCompositeOperation = 'lighter';

    for (let i = cursorSparks.length - 1; i >= 0; i--) {
      const s = cursorSparks[i];
      s.life += dt;
      if (s.life >= s.maxLife) {
        cursorSparks.splice(i, 1);
        continue;
      }
      s.x += s.vx;
      s.y += s.vy;
      s.vx *= 0.96;
      s.vy *= 0.96;
      const k = 1 - s.life / s.maxLife;
      const twinkle = 0.55 + 0.45 * Math.sin(s.twinkle + s.life * 18);
      const alpha = Math.pow(k, 1.45) * twinkle;

      if (s.isStar) {
        drawFourPointStar(fxCtx, s.x, s.y, s.size * (0.45 + 0.55 * k), alpha, s.color);
      } else {
        fxCtx.save();
        fxCtx.globalAlpha = alpha * 0.9;
        fxCtx.fillStyle = s.color;
        fxCtx.shadowColor = '#ff2644';
        fxCtx.shadowBlur = 8;
        fxCtx.beginPath();
        fxCtx.arc(s.x, s.y, s.size * (0.4 + 0.6 * k), 0, Math.PI * 2);
        fxCtx.fill();
        fxCtx.restore();
      }
    }

    fxCtx.globalCompositeOperation = 'source-over';
  }

  /* ------------------------------------------------------------------------
     State, Camera Orbit & Controls
     ------------------------------------------------------------------------ */
  const VIEW_PRESETS = [
    { name: 'Hero',       pitch: 0.12,  dist: 5.95, targetY: -0.32 },
    { name: 'Bloom 360°', pitch: 1.18,  dist: 3.45, targetY: 0.65 },
    { name: 'Side',       pitch: -0.02, dist: 5.45, targetY: -0.28 },
    { name: 'Low Glow',   pitch: -0.44, dist: 5.20, targetY: 0.05 },
  ];

  const state = {
    playing: true,
    tumbleAll: false,
    showRibbon: true,
    showPetals: false,
    speed: 1.0,
    viewIndex: 0,
    // Camera orbit angles (full 360° unrestricted!)
    camYaw: 0.25,
    camPitch: VIEW_PRESETS[0].pitch,
    camDist: VIEW_PRESETS[0].dist,
    targetY: VIEW_PRESETS[0].targetY,
    // Smooth target goals for preset transitions
    goalPitch: null,
    goalDist: null,
    goalTargetY: null,
    // Rose rotation angles (360° continuous animation)
    roseYaw: 0,
    rosePitch: 0,
    roseRoll: 0,
    // Drag inertia
    dragging: false,
    dragX: 0,
    dragY: 0,
    velYaw: 0,
    velPitch: 0,
  };

  function resizeCanvases() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = window.innerWidth;
    const h = window.innerHeight;

    glCanvas.width = Math.max(1, Math.floor(w * dpr));
    glCanvas.height = Math.max(1, Math.floor(h * dpr));
    glCanvas.style.width = w + 'px';
    glCanvas.style.height = h + 'px';
    gl.viewport(0, 0, glCanvas.width, glCanvas.height);

    fxCanvas.width = Math.max(1, Math.floor(w * dpr));
    fxCanvas.height = Math.max(1, Math.floor(h * dpr));
    fxCanvas.style.width = w + 'px';
    fxCanvas.style.height = h + 'px';
    fxCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  window.addEventListener('resize', resizeCanvases);
  resizeCanvases();

  /* --- Pointer / Touch 360° Drag Orbit & Sparkle Trail --- */
  let awakeTimer = null;
  function wakeHud() {
    document.body.classList.add('hud-awake');
    clearTimeout(awakeTimer);
    awakeTimer = setTimeout(() => {
      document.body.classList.remove('hud-awake');
    }, 2600);
  }

  window.addEventListener('pointermove', (e) => {
    wakeHud();
    if (lastPointerX < -500) {
      lastPointerX = e.clientX;
      lastPointerY = e.clientY;
    }
    const dx = e.clientX - lastPointerX;
    const dy = e.clientY - lastPointerY;
    pointerX = e.clientX;
    pointerY = e.clientY;
    if (Math.hypot(dx, dy) > 1.2) {
      spawnCursorSparks(pointerX, pointerY, dx, dy);
    }
    lastPointerX = e.clientX;
    lastPointerY = e.clientY;

    if (state.dragging) {
      const mx = e.clientX - state.dragX;
      const my = e.clientY - state.dragY;
      state.dragX = e.clientX;
      state.dragY = e.clientY;
      state.velYaw = -mx * 0.0085;
      state.velPitch = my * 0.0075;
      state.camYaw += state.velYaw;
      state.camPitch += state.velPitch;
      state.goalPitch = null;
    }
  });

  glCanvas.addEventListener('pointerdown', (e) => {
    state.dragging = true;
    state.dragX = e.clientX;
    state.dragY = e.clientY;
    state.velYaw = 0;
    state.velPitch = 0;
    state.goalPitch = null;
    glCanvas.setPointerCapture?.(e.pointerId);
  });

  window.addEventListener('pointerup', () => {
    state.dragging = false;
  });

  glCanvas.addEventListener('pointerleave', () => {
    lastPointerX = -999;
  });

  // Smooth scroll-wheel zoom
  glCanvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    state.goalDist = null;
    state.camDist = Math.max(2.6, Math.min(10.5, state.camDist + e.deltaY * 0.0032));
  }, { passive: false });

  // Double-click resets view smoothly
  glCanvas.addEventListener('dblclick', resetView);

  /* --- HUD Controls & Keyboard Shortcuts --- */
  const btnPlay = document.getElementById('btn-play');
  const btnTumble = document.getElementById('btn-tumble');
  const btnRibbon = document.getElementById('btn-ribbon');
  const btnPetals = document.getElementById('btn-petals');
  const btnView = document.getElementById('btn-view');
  const viewLabel = document.getElementById('view-label');
  const btnReset = document.getElementById('btn-reset');
  const btnHud = document.getElementById('btn-hud');
  const speedSlider = document.getElementById('speed-slider');
  const speedValue = document.getElementById('speed-value');

  function togglePlay() {
    state.playing = !state.playing;
    btnPlay.classList.toggle('active', state.playing);
    btnPlay.setAttribute('aria-pressed', String(state.playing));
  }

  function toggleTumble() {
    state.tumbleAll = !state.tumbleAll;
    btnTumble.classList.toggle('active', state.tumbleAll);
    btnTumble.setAttribute('aria-pressed', String(state.tumbleAll));
    if (!state.tumbleAll) {
      // Smoothly return pitch/roll upright when exiting full tumble
      state.rosePitch = state.rosePitch % (Math.PI * 2);
      state.roseRoll = state.roseRoll % (Math.PI * 2);
    }
  }

  function toggleRibbon() {
    state.showRibbon = !state.showRibbon;
    btnRibbon.classList.toggle('active', state.showRibbon);
    btnRibbon.setAttribute('aria-pressed', String(state.showRibbon));
  }

  function togglePetals() {
    state.showPetals = !state.showPetals;
    btnPetals.classList.toggle('active', state.showPetals);
    btnPetals.setAttribute('aria-pressed', String(state.showPetals));
  }

  function cycleView() {
    state.viewIndex = (state.viewIndex + 1) % VIEW_PRESETS.length;
    const p = VIEW_PRESETS[state.viewIndex];
    viewLabel.textContent = p.name;
    state.goalPitch = p.pitch;
    state.goalDist = p.dist;
    state.goalTargetY = p.targetY;
  }

  function resetView() {
    state.viewIndex = 0;
    const p = VIEW_PRESETS[0];
    viewLabel.textContent = p.name;
    state.goalPitch = p.pitch;
    state.goalDist = p.dist;
    state.goalTargetY = p.targetY;
    state.camYaw = 0.25;
    state.velYaw = 0;
    state.velPitch = 0;
    state.rosePitch = 0;
    state.roseRoll = 0;
    if (state.tumbleAll) toggleTumble();
  }

  btnPlay.addEventListener('click', togglePlay);
  btnTumble.addEventListener('click', toggleTumble);
  btnRibbon.addEventListener('click', toggleRibbon);
  btnPetals.addEventListener('click', togglePetals);
  btnView.addEventListener('click', cycleView);
  btnReset.addEventListener('click', resetView);
  btnHud.addEventListener('click', () => {
    document.body.classList.toggle('hud-hidden');
  });

  speedSlider.addEventListener('input', () => {
    state.speed = parseFloat(speedSlider.value);
    speedValue.textContent = state.speed.toFixed(1) + '×';
  });

  window.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT') return;
    switch (e.key.toLowerCase()) {
      case ' ':
        e.preventDefault();
        togglePlay();
        break;
      case 't':
        toggleTumble();
        break;
      case 's':
        toggleRibbon();
        break;
      case 'p':
        togglePetals();
        break;
      case 'v':
        cycleView();
        break;
      case 'r':
        resetView();
        break;
      case 'h':
        document.body.classList.toggle('hud-hidden');
        break;
    }
  });

  /* ------------------------------------------------------------------------
     Main Render Loop (60fps smooth 360° rotations across every element)
     ------------------------------------------------------------------------ */
  let lastTime = performance.now();
  let simTime = 0;

  function render(now) {
    const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) * 0.001));
    lastTime = now;

    if (state.playing) {
      simTime += dt * state.speed;
      // Continuous smooth 360° Y-axis turntable rotation
      state.roseYaw += dt * 0.56 * state.speed;
      if (state.tumbleAll) {
        // Full 360° rotation across ALL axes (Yaw + Pitch + Roll)
        state.rosePitch += dt * 0.42 * state.speed;
        state.roseRoll += dt * 0.29 * state.speed;
      } else {
        // Gentle living sway returning upright smoothly
        state.rosePitch += (Math.sin(simTime * 0.85) * 0.06 - state.rosePitch) * Math.min(1, dt * 4.5);
        state.roseRoll += (Math.cos(simTime * 0.65) * 0.045 - state.roseRoll) * Math.min(1, dt * 4.5);
      }
    }

    // Apply silky camera drag inertia
    if (!state.dragging) {
      state.camYaw += state.velYaw;
      state.camPitch += state.velPitch;
      state.velYaw *= 0.92;
      state.velPitch *= 0.92;
    }

    // Smooth camera preset transitions
    if (state.goalPitch !== null) {
      state.camPitch += (state.goalPitch - state.camPitch) * Math.min(1, dt * 5.2);
      if (Math.abs(state.goalPitch - state.camPitch) < 0.002) state.goalPitch = null;
    }
    if (state.goalDist !== null) {
      state.camDist += (state.goalDist - state.camDist) * Math.min(1, dt * 5.2);
      if (Math.abs(state.goalDist - state.camDist) < 0.002) state.goalDist = null;
    }
    if (state.goalTargetY !== null) {
      state.targetY += (state.goalTargetY - state.targetY) * Math.min(1, dt * 5.2);
      if (Math.abs(state.goalTargetY - state.targetY) < 0.002) state.goalTargetY = null;
    }

    // Compute camera position on full 360° sphere around target
    const target = [0, state.targetY, 0];
    const cosP = Math.cos(state.camPitch);
    const camPos = [
      Math.sin(state.camYaw) * cosP * state.camDist,
      target[1] + Math.sin(state.camPitch) * state.camDist,
      Math.cos(state.camYaw) * cosP * state.camDist,
    ];
    // Handle polar flip smoothly so user can orbit a FULL 360° vertically without gimbal snap!
    const up = [0, cosP >= 0 ? 1 : -1, 0];

    const aspect = glCanvas.width / Math.max(1, glCanvas.height);
    const proj = mat4.perspective(0.76, aspect, 0.1, 45);
    const view = mat4.lookAt(camPos, target, up);
    const vp = mat4.multiply(proj, view);

    // Rose world transform (full 360° multi-axis rotation + gentle float)
    const bobY = Math.sin(simTime * 0.9) * 0.055;
    let roseModel = mat4.translate(0, bobY, 0);
    roseModel = mat4.multiply(roseModel, mat4.rotateY(state.roseYaw));
    roseModel = mat4.multiply(roseModel, mat4.rotateX(state.rosePitch));
    roseModel = mat4.multiply(roseModel, mat4.rotateZ(state.roseRoll));
    const roseNormalMat = mat4.normalMatrix3FromMat4(roseModel);

    // Dynamic 360° orbiting sparkle comet light
    const cometAngle = simTime * 1.18 + 0.5;
    const cometPos = ribbonPoint(cometAngle);
    const sparkLightPos = state.showRibbon ? cometPos : [0, 2.2, 1.5];
    const sparkLightColor = state.showRibbon ? [1.0, 0.42, 0.50] : [0.35, 0.08, 0.08];

    // --- WebGL Draw Pass ---
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.disable(gl.CULL_FACE); // double-sided petals & leaves for crisp 360° viewing

    // 1. Draw Crimson Rose Bloom
    gl.useProgram(roseProg);
    bindMeshBuffers(roseBuffers, roseLoc);
    gl.uniformMatrix4fv(roseLoc.uModel, false, roseModel);
    gl.uniformMatrix4fv(roseLoc.uVP, false, vp);
    gl.uniformMatrix3fv(roseLoc.uNormalMat, false, roseNormalMat);
    gl.uniform3fv(roseLoc.uCamPos, camPos);
    gl.uniform3fv(roseLoc.uSparkLightPos, sparkLightPos);
    gl.uniform3fv(roseLoc.uSparkLightColor, sparkLightColor);
    gl.uniform1f(roseLoc.uTime, simTime);
    gl.uniform1f(roseLoc.uPulseAmp, 0.022);
    gl.drawElements(gl.TRIANGLES, roseBuffers.count, gl.UNSIGNED_SHORT, 0);

    // 2. Draw Optional 360° Tumbling Floating Petals
    if (state.showPetals) {
      bindMeshBuffers(petalBuffers, roseLoc);
      gl.uniform1f(roseLoc.uPulseAmp, 0.0);
      for (let i = 0; i < floatingPetals.length; i++) {
        const fp = floatingPetals[i];
        const ang = fp.angle + simTime * fp.orbitSpeed;
        const px = Math.cos(ang) * fp.radius;
        const pz = Math.sin(ang) * fp.radius;
        const py = fp.yBase + Math.sin(simTime * fp.bobSpeed + fp.phase) * fp.bobAmp;

        let pm = mat4.translate(px, py, pz);
        pm = mat4.multiply(pm, mat4.rotateY(fp.ry + simTime * fp.vry));
        pm = mat4.multiply(pm, mat4.rotateX(fp.rx + simTime * fp.vrx));
        pm = mat4.multiply(pm, mat4.rotateZ(fp.rz + simTime * fp.vrz));
        pm = mat4.multiply(pm, mat4.scale(fp.scale, fp.scale, fp.scale));
        const pNorm = mat4.normalMatrix3FromMat4(pm);

        gl.uniformMatrix4fv(roseLoc.uModel, false, pm);
        gl.uniformMatrix3fv(roseLoc.uNormalMat, false, pNorm);
        gl.drawElements(gl.TRIANGLES, petalBuffers.count, gl.UNSIGNED_SHORT, 0);
      }
    }

    // 3. Draw Receptacle, Sepals, Stem, Thorns & Warm-Lit Green Leaves
    gl.useProgram(botProg);
    bindMeshBuffers(botBuffers, botLoc);
    gl.uniformMatrix4fv(botLoc.uModel, false, roseModel);
    gl.uniformMatrix4fv(botLoc.uVP, false, vp);
    gl.uniformMatrix3fv(botLoc.uNormalMat, false, roseNormalMat);
    gl.uniform3fv(botLoc.uCamPos, camPos);
    gl.uniform3fv(botLoc.uSparkLightPos, sparkLightPos);
    gl.uniform3fv(botLoc.uSparkLightColor, sparkLightColor);
    gl.drawElements(gl.TRIANGLES, botBuffers.count, gl.UNSIGNED_SHORT, 0);

    // 4. Populate & Draw Depth-Tested 360° Additive Particles (Sparkle Ribbon + Bokeh Embers)
    let pIdx = 0;

    // Ambient floating red/amber bokeh embers orbiting 360°
    for (let i = 0; i < EMBER_COUNT; i++) {
      const em = embers[i];
      const ang = em.angle + simTime * em.orbitSpeed;
      const x = Math.cos(ang) * em.radius;
      const z = Math.sin(ang) * em.radius;
      const y = em.yBase + Math.sin(simTime * em.bobSpeed + em.phase) * em.bobAmp;
      const twinkle = 0.42 + 0.58 * (Math.sin(simTime * (1.8 + em.bobSpeed) + em.phase) * 0.5 + 0.5);

      pPosData[pIdx * 3] = x;
      pPosData[pIdx * 3 + 1] = y;
      pPosData[pIdx * 3 + 2] = z;

      pColData[pIdx * 4] = em.color[0];
      pColData[pIdx * 4 + 1] = em.color[1];
      pColData[pIdx * 4 + 2] = em.color[2];
      pColData[pIdx * 4 + 3] = twinkle * (em.type > 0.5 ? 0.85 : 0.62);

      pSizeData[pIdx] = em.size;
      pTypeData[pIdx] = em.type;
      pIdx++;
    }

    // 360° Swirling fairy-dust sparkle ribbon
    if (state.showRibbon) {
      for (let i = 0; i < RIBBON_COUNT; i++) {
        const rs = ribbonSeeds[i];
        const th = cometAngle - rs.lag;
        const base = ribbonPoint(th);

        // Organic shimmer drift widening along the tail
        const flutterX = Math.sin(simTime * 2.1 + rs.twinklePhase) * rs.radialOffset;
        const flutterZ = Math.cos(simTime * 1.9 + rs.twinklePhase) * rs.radialOffset;
        const flutterY = Math.sin(simTime * 2.4 - rs.u * 4.5 + rs.twinklePhase) * rs.yOffset;

        pPosData[pIdx * 3] = base[0] + flutterX;
        pPosData[pIdx * 3 + 1] = base[1] + flutterY;
        pPosData[pIdx * 3 + 2] = base[2] + flutterZ;

        // Pure white stars gleaming through a fiery crimson & blush-pink fairy ribbon
        const fade = Math.pow(1 - rs.u, 1.22);
        const tw = 0.48 + 0.52 * (Math.sin(simTime * rs.twinkleSpeed + rs.twinklePhase) * 0.5 + 0.5);
        const isBrightStar = rs.isStar > 0.5;
        pColData[pIdx * 4] = 1.0;
        pColData[pIdx * 4 + 1] = isBrightStar
          ? Math.min(1.0, 0.55 + 0.42 * (1 - rs.u))
          : Math.min(0.6, 0.08 + 0.34 * (1 - rs.u));
        pColData[pIdx * 4 + 2] = isBrightStar
          ? Math.min(1.0, 0.60 + 0.38 * (1 - rs.u * 0.7))
          : Math.min(0.55, 0.14 + 0.28 * (1 - rs.u));
        pColData[pIdx * 4 + 3] = fade * tw * (isBrightStar ? 1.0 : 0.85);

        pSizeData[pIdx] = rs.baseSize * (0.72 + 0.58 * tw);
        pTypeData[pIdx] = rs.isStar;
        pIdx++;
      }

      // Luminous star-head flares leading the 360° sparkle ribbon
      for (let h = 0; h < 2; h++) {
        pPosData[pIdx * 3] = cometPos[0];
        pPosData[pIdx * 3 + 1] = cometPos[1];
        pPosData[pIdx * 3 + 2] = cometPos[2];

        pColData[pIdx * 4] = 1.0;
        pColData[pIdx * 4 + 1] = h === 0 ? 0.92 : 0.48;
        pColData[pIdx * 4 + 2] = h === 0 ? 0.94 : 0.55;
        pColData[pIdx * 4 + 3] = h === 0 ? 1.0 : 0.7;

        pSizeData[pIdx] = h === 0 ? 0.34 : 0.48;
        pTypeData[pIdx] = h === 0 ? 1.0 : 0.0;
        pIdx++;
      }
    }

    gl.useProgram(partProg);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    gl.depthMask(false); // particles occlude behind stem/rose but never block each other

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    gl.uniformMatrix4fv(partLoc.uVP, false, vp);
    gl.uniform1f(partLoc.uDpr, dpr);

    gl.bindBuffer(gl.ARRAY_BUFFER, pPosBuf);
    gl.bufferData(gl.ARRAY_BUFFER, pPosData.subarray(0, pIdx * 3), gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(partLoc.aPos);
    gl.vertexAttribPointer(partLoc.aPos, 3, gl.FLOAT, false, 0, 0);

    gl.bindBuffer(gl.ARRAY_BUFFER, pColBuf);
    gl.bufferData(gl.ARRAY_BUFFER, pColData.subarray(0, pIdx * 4), gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(partLoc.aColor);
    gl.vertexAttribPointer(partLoc.aColor, 4, gl.FLOAT, false, 0, 0);

    gl.bindBuffer(gl.ARRAY_BUFFER, pSizeBuf);
    gl.bufferData(gl.ARRAY_BUFFER, pSizeData.subarray(0, pIdx), gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(partLoc.aSize);
    gl.vertexAttribPointer(partLoc.aSize, 1, gl.FLOAT, false, 0, 0);

    gl.bindBuffer(gl.ARRAY_BUFFER, pTypeBuf);
    gl.bufferData(gl.ARRAY_BUFFER, pTypeData.subarray(0, pIdx), gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(partLoc.aType);
    gl.vertexAttribPointer(partLoc.aType, 1, gl.FLOAT, false, 0, 0);

    gl.drawArrays(gl.POINTS, 0, pIdx);
    gl.depthMask(true);

    // 5. Draw interactive 2D mouse/touch sparkle trail overlay
    updateAndDrawCursorTrail(dt);

    requestAnimationFrame(render);
  }

  requestAnimationFrame(render);
})();
