/**
 * 把 TalktoFit 3D 的身体 rig（TTF1 自定义二进制）转成标准 GLB。
 *
 * 来源: https://github.com/cihataykas/talktofit-3d-exercises
 *        (MIT License, Copyright (c) 2026 Mustafa Cihat Aykaş)
 *   data/rigs/body-palm-*.{json,bin} —— 身体网格 + 蒙皮权重
 *   data/skins/*.jpg                  —— 肌肉纹理（écorché 观感）
 *
 * 转换内容：
 *   · 顶点静止位置      ← bind 数组还原（含手部 grip 的局部轴变换，公式取自 rig.py）
 *   · 蒙皮权重          ← spans/bones/bind 第 4 个分量，>4 影响时取权重最大的 4 个并归一化
 *   · 骨骼 + 层级       ← 静止关节中心（取自 rig.py / body.py 的实测常量）
 *   · 逆绑定矩阵        ← 由骨骼静止世界变换求逆
 *   · 肌肉纹理          ← 作为 baseColor 贴图内嵌
 *   · 骨骼重命名        ← TTF 的 L 是负 x（角色右手），这里换成解剖规范名，避免左右搞反
 *
 * 用法: node scripts/ttf-to-glb.mjs <rig.json> <rig.bin> <skin.jpg> <out.glb> [male|female]
 */
import fs from 'node:fs';
import * as THREE from 'three';

const [rigJsonPath, rigBinPath, skinPath, outPath, sexArg] = process.argv.slice(2);
if (!rigJsonPath || !rigBinPath || !skinPath || !outPath) {
  console.error('用法: node scripts/ttf-to-glb.mjs <rig.json> <rig.bin> <skin.jpg> <out.glb> [male|female]');
  process.exit(1);
}
const sex = sexArg === 'female' ? 'female' : 'male';
const female = sex === 'female';
const H = female ? 1.71 : 1.82;

const header = JSON.parse(fs.readFileSync(rigJsonPath, 'utf8'));
const raw = fs.readFileSync(rigBinPath);
const view = (key, Type) => {
  const [o, n] = header.layout[key];
  return new Type(raw.buffer, raw.byteOffset + o, n / Type.BYTES_PER_ELEMENT).slice();
};
const weld = view('weld', Uint16Array);
const uv = view('uv', Uint16Array);
const indices = view('indices', Uint16Array);
const spans = view('spans', Uint8Array);
const bones = view('bones', Uint8Array);
const bind = view('bind', Float32Array);

// ---------------- 静止关节中心（与 rig.py / body.py 一致） ----------------
const C = {
  hip: [0.092, 0.955, -0.015],
  knee: [0.126, 0.53, -0.045],
  ankle: [0.145, 0.085, -0.066],
  waist: [0, 1.1, -0.02],
  neck: [0, 1.525, -0.055],
};
const sideAt = {
  shoulder: female ? [0.081, 0.795, -0.039] : [0.106, 0.782, -0.029],
  elbow: female ? [0.132, 0.646, -0.035] : [0.162, 0.641, -0.032],
  wrist: female ? [0.184, 0.541, 0] : [0.212, 0.52, -0.004],
};
// body-palm = 闭合手型（非平摊）。rig.py 里 open 仅在 rig 名含 '-palm-' 且手平摊时才为真
const along = new THREE.Vector3(-0.35, -1, 0.1).normalize();
const side = new THREE.Vector3().crossVectors(along, new THREE.Vector3(0, 0, 1)).normalize();
const third = new THREE.Vector3().crossVectors(side, along).normalize();
const gripR = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(side, along, third));

const at = {};
for (const [s, k] of [[-1, 'L'], [1, 'R']]) {
  const p = (x, y, z) => [s * x * H, y * H, z * H];
  at['shoulder' + k] = p(...sideAt.shoulder);
  at['elbow' + k] = p(...sideAt.elbow);
  at['wrist' + k] = p(...sideAt.wrist);
  const a = new THREE.Vector3(s * 0.35, -1, 0.1).normalize();
  const sd = new THREE.Vector3().crossVectors(a, new THREE.Vector3(0, 0, 1)).normalize();
  const th = new THREE.Vector3().crossVectors(sd, a).normalize();
  const R = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(sd, a, th));
  const off = new THREE.Vector3(0, 0.09, 0.015).applyQuaternion(R);
  at['gripR' + k] = R;
  at['grip' + k] = [at['wrist' + k][0] + off.x, at['wrist' + k][1] + off.y, at['wrist' + k][2] + off.z];
}

// ---------------- 顶点静止位置 + 权重 ----------------
const nSkin = spans.length;
const rest = new Float32Array(nSkin * 3);
// 每个影响所属的 skin 顶点
let ci = 0;
const owner = new Uint16Array(bind.length / 4);
for (let v = 0; v < nSkin; v++) for (let j = 0; j < spans[v]; j++) owner[ci++] = v;

for (let c = 0; c < bind.length / 4; c++) {
  const v = owner[c];
  const b = bones[c];
  const w = bind[4 * c + 3];
  let x = bind[4 * c], y = bind[4 * c + 1], z = bind[4 * c + 2];
  const name = header.joints[b];
  if (name.startsWith('grip')) {
    // 手部顶点存于手部自身局部轴 → 还原回身体空间
    const k = name.endsWith('L') ? 'L' : 'R';
    const q = at['gripR' + k];
    const g = at['grip' + k];
    const p = new THREE.Vector3(x, y, z).applyQuaternion(q);
    x = p.x + w * g[0];
    y = p.y + w * g[1];
    z = p.z + w * g[2];
  }
  rest[3 * v] += x;
  rest[3 * v + 1] += y;
  rest[3 * v + 2] += z;
}

// ---------------- 骨骼定义（TTF 的 L=负 x=角色右手 → 换成解剖规范名） ----------------
const flip = { L: 'R', R: 'L' };
const jointMap = {};
for (const [ttf, canon] of [
  ['pelvis', 'hips'], ['chest', 'chest'], ['head', 'head'],
  ['thighL', 'upperLegR'], ['thighR', 'upperLegL'],
  ['shinL', 'lowerLegR'], ['shinR', 'lowerLegL'],
  ['footL', 'footR'], ['footR', 'footL'],
  ['upperL', 'upperArmR'], ['upperR', 'upperArmL'],
  ['fore0L', 'lowerArmR'], ['fore0R', 'lowerArmL'],
  ['fore1L', 'lowerArmR1'], ['fore1R', 'lowerArmL1'],
  ['fore2L', 'lowerArmR2'], ['fore2R', 'lowerArmL2'],
  ['gripL', 'handR'], ['gripR', 'handL'],
]) jointMap[ttf] = canon;

const posOf = {};
const rotOf = {};
for (const ttf of header.joints) {
  const canon = jointMap[ttf];
  const sideK = ttf.endsWith('L') ? 'L' : ttf.endsWith('R') ? 'R' : '';
  if (ttf === 'pelvis') posOf[canon] = [0, C.hip[1], C.hip[2]];
  else if (ttf === 'chest') posOf[canon] = [0, C.waist[1], C.waist[2]];
  else if (ttf === 'head') posOf[canon] = [0, C.neck[1], C.neck[2]];
  rotOf[canon] = new THREE.Quaternion();
  if (ttf.startsWith('grip')) rotOf[canon] = at['gripR' + sideK].clone();
}
// 清晰的关节中心
for (const [s, k] of [[-1, 'L'], [1, 'R']]) {
  const p = (x, y, z) => [s * x * H, y * H, z * H];
  const canonSide = flip[k];
  const pC = (x, y, z) => [s * x, y, z]; // CENTRES 已经是米
  posOf['upperLeg' + canonSide] = pC(...C.hip);
  posOf['lowerLeg' + canonSide] = pC(...C.knee);
  posOf['foot' + canonSide] = pC(...C.ankle);
  posOf['upperArm' + canonSide] = at['shoulder' + k];
  posOf['lowerArm' + canonSide] = at['elbow' + k];
  posOf['lowerArm' + canonSide + '1'] = at['elbow' + k];
  posOf['lowerArm' + canonSide + '2'] = at['elbow' + k];
  posOf['hand' + canonSide] = at['grip' + k];
}

// 层级
const children = {};
const addChild = (p, c) => { (children[p] ??= []).push(c); };
addChild('hips', 'chest');
addChild('chest', 'head');
for (const s of ['L', 'R']) {
  addChild('chest', 'upperArm' + s);
  addChild('upperArm' + s, 'lowerArm' + s);
  addChild('lowerArm' + s, 'lowerArm' + s + '1');
  addChild('lowerArm' + s + '1', 'lowerArm' + s + '2');
  addChild('lowerArm' + s + '2', 'hand' + s);
  addChild('hips', 'upperLeg' + s);
  addChild('upperLeg' + s, 'lowerLeg' + s);
  addChild('lowerLeg' + s, 'foot' + s);
}
const boneNames = ['hips', 'chest', 'head',
  'upperArmL', 'lowerArmL', 'lowerArmL1', 'lowerArmL2', 'handL',
  'upperArmR', 'lowerArmR', 'lowerArmR1', 'lowerArmR2', 'handR',
  'upperLegL', 'lowerLegL', 'footL', 'upperLegR', 'lowerLegR', 'footR'];
for (const b of boneNames) if (!posOf[b]) throw new Error('缺少骨骼位置: ' + b);

// ---------------- 世界矩阵 / 局部变换 ----------------
const world = {};
const qWorld = {};
function computeWorld(name, parent) {
  const q = parent ? qWorld[parent].clone().multiply(rotOf[name]) : rotOf[name].clone();
  qWorld[name] = q;
  const local = parent
    ? new THREE.Vector3(...posOf[name]).sub(new THREE.Vector3(...posOf[parent])).applyQuaternion(qWorld[parent].clone().invert())
    : new THREE.Vector3(...posOf[name]);
  world[name] = { q, t: new THREE.Vector3(...posOf[name]), local };
}
// 根
computeWorld('hips', null);
const walk = (name) => { for (const c of children[name] ?? []) { computeWorld(c, name); walk(c); } };
walk('hips');

// ---------------- 网格（绘制顶点） ----------------
const nDrawn = weld.length;
const position = new Float32Array(nDrawn * 3);
const uvArr = new Float32Array(nDrawn * 2);
const jointsAttr = new Uint16Array(nDrawn * 4);
const weightsAttr = new Float32Array(nDrawn * 4);

// skin 顶点 → 影响列表
const start = new Uint32Array(nSkin + 1);
for (let v = 0; v < nSkin; v++) start[v + 1] = start[v] + spans[v];
const boneIndex = new Map(boneNames.map((n, i) => [n, i]));

for (let d = 0; d < nDrawn; d++) {
  const v = weld[d];
  position[3 * d] = rest[3 * v];
  position[3 * d + 1] = rest[3 * v + 1];
  position[3 * d + 2] = rest[3 * v + 2];
  uvArr[2 * d] = uv[2 * d] / 65535;
  uvArr[2 * d + 1] = uv[2 * d + 1] / 65535;

  // 收集影响并取权重最大的 4 个
  const infl = [];
  for (let c = start[v]; c < start[v + 1]; c++) {
    const w = bind[4 * c + 3];
    if (w > 0) infl.push({ bone: jointMap[header.joints[bones[c]]], w });
  }
  infl.sort((a, b) => b.w - a.w);
  const keep = infl.slice(0, 4);
  const sum = keep.reduce((s, x) => s + x.w, 0) || 1;
  for (let i = 0; i < 4; i++) {
    if (i < keep.length) {
      jointsAttr[4 * d + i] = boneIndex.get(keep[i].bone);
      weightsAttr[4 * d + i] = keep[i].w / sum;
    }
  }
}

// 法线（按三角形累加，等价于参考实现的 shade()）
const normals = new Float32Array(nDrawn * 3);
for (let t = 0; t < indices.length; t += 3) {
  const a = indices[t] * 3, b = indices[t + 1] * 3, c = indices[t + 2] * 3;
  const ux = position[b] - position[a], uy = position[b + 1] - position[a + 1], uz = position[b + 2] - position[a + 2];
  const vx = position[c] - position[a], vy = position[c + 1] - position[a + 1], vz = position[c + 2] - position[a + 2];
  const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  for (const k of [a, b, c]) { normals[k] += nx; normals[k + 1] += ny; normals[k + 2] += nz; }
}
for (let i = 0; i < normals.length; i += 3) {
  const l = Math.hypot(normals[i], normals[i + 1], normals[i + 2]) || 1;
  normals[i] /= l; normals[i + 1] /= l; normals[i + 2] /= l;
}


// ---------------- 肌群划分（移植自 TalktoFit motions/muscles.py，MIT） ----------------
// 输入：每三角面的静止位置 + 去重后的顶点权重；输出：每三角面的肌群序号（-1 = 其余身体）
const MUSCLE_NAMES = [
  'Side Delts', 'Front Delts', 'Rear Delts', 'Biceps', 'Triceps', 'Forearms',
  'Chest', 'Core', 'Obliques', 'Glutes', 'Lower Back', 'Lats', 'Upper Back',
  'Traps', 'Quads', 'Adductors', 'Hamstrings', 'Calves', 'Abductors',
  'Hip Flexors', 'Tibialis', 'Neck',
];

// 每绘制顶点的关节权重（用规范名）
const drawWeights = new Array(nDrawn);
for (let d = 0; d < nDrawn; d++) {
  const w = {};
  const v = weld[d];
  for (let c = start[v]; c < start[v + 1]; c++) {
    const name = jointMap[header.joints[bones[c]]];
    w[name] = (w[name] ?? 0) + bind[4 * c + 3];
  }
  drawWeights[d] = w;
}
const triCount = indices.length / 3;
const triMuscle = new Int16Array(triCount).fill(-1);
const triCentroid = new Float32Array(triCount * 3);
const triNormal = new Float32Array(triCount * 3);
const triW = new Array(triCount);
const triT = new Float32Array(triCount);
const triFront = new Float32Array(triCount);
const triLateral = new Float32Array(triCount);
for (let t = 0; t < triCount; t++) {
  const ia = indices[3 * t] * 3, ib = indices[3 * t + 1] * 3, ic = indices[3 * t + 2] * 3;
  for (let k = 0; k < 3; k++) triCentroid[3 * t + k] = (position[ia + k] + position[ib + k] + position[ic + k]) / 3;
  const ux = position[ib] - position[ia], uy = position[ib + 1] - position[ia + 1], uz = position[ib + 2] - position[ia + 2];
  const vx = position[ic] - position[ia], vy = position[ic + 1] - position[ia + 1], vz = position[ic + 2] - position[ia + 2];
  const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  const nl = Math.hypot(nx, ny, nz) || 1e-12;
  triNormal[3 * t] = nx / nl; triNormal[3 * t + 1] = ny / nl; triNormal[3 * t + 2] = nz / nl;
  const names = [indices[3 * t], indices[3 * t + 1], indices[3 * t + 2]].map((i) => drawWeights[i]);
  const w = {};
  for (const nm of ['chest', 'hips', 'upperLegL', 'upperLegR', 'lowerLegL', 'lowerLegR',
    'upperArmL', 'upperArmR', 'lowerArmL', 'lowerArmR', 'lowerArmL1', 'lowerArmR1']) {
    w[nm] = (names.reduce((s, x) => s + (x[nm] ?? 0), 0)) / 3;
  }
  triW[t] = w;
  // 手臂局部坐标（沿臂长 t、前 front、外侧 lateral），左右侧分别算
  const cx = triCentroid[3 * t];
  for (const [s, k] of [[-1, 'L'], [1, 'R']]) {
    if (cx * s <= 0) continue;
    const a = at['shoulder' + k];
    const b = at['elbow' + k];
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
    const L = Math.hypot(dx, dy, dz) || 1e-9;
    const d = [dx / L, dy / L, dz / L];
    const q = [cx - a[0], triCentroid[3 * t + 1] - a[1], triCentroid[3 * t + 2] - a[2]];
    const qd = q[0] * d[0] + q[1] * d[1] + q[2] * d[2];
    triT[t] = qd / L;
    const r = [q[0] - qd * d[0], q[1] - qd * d[1], q[2] - qd * d[2]];
    // out2 = [s,0,0] - d*(d[0]*s)
    let o2 = [s - d[0] * (d[0] * s), -d[1] * (d[0] * s), -d[2] * (d[0] * s)];
    const o2l = Math.hypot(o2[0], o2[1], o2[2]) || 1e-9;
    o2 = [o2[0] / o2l, o2[1] / o2l, o2[2] / o2l];
    triFront[t] = r[2];
    triLateral[t] = r[0] * o2[0] + r[1] * o2[1] + r[2] * o2[2];
  }
}
for (let t = 0; t < triCount; t++) {
  const cx = triCentroid[3 * t], cy = triCentroid[3 * t + 1], cz = triCentroid[3 * t + 2];
  const nx = triNormal[3 * t], ny = triNormal[3 * t + 1], nz = triNormal[3 * t + 2];
  const u = Math.abs(cx) / H, v = cy / H, z = cz / H;
  const out = Math.sign(cx), nxs = nx * out;
  const w = triW[t];
  const trunk = w.chest + w.hips > 0.5;
  const thigh = w.upperLegL + w.upperLegR > 0.5;
  const shin = w.lowerLegL + w.lowerLegR > 0.5;
  const ang = (Math.atan2(triFront[t], triLateral[t]) * 180) / Math.PI;
  const arm = w.upperArmL + w.upperArmR > 0.5;
  const near = w.upperArmL + w.upperArmR > 0.12;
  const tAlong = triT[t];
  const delt = near && tAlong > -0.32 && tAlong < 0.47 - 0.0011 * Math.abs(ang) && triLateral[t] > -0.012;
  const inner = nxs < -0.45;
  const A = {
    'Side Delts': delt && Math.abs(ang) <= 38,
    'Front Delts': delt && ang > 38 && ang < 125,
    'Rear Delts': delt && ang < -38,
    Biceps: arm && tAlong > 0.28 && tAlong < 0.97 && ang > 25 && ang < 165,
    Triceps: arm && tAlong > 0.22 && tAlong < 0.95 && (ang <= 5 || ang >= 172),
    Forearms: w.lowerArmL + w.lowerArmR + w.lowerArmL1 + w.lowerArmR1 > 0.5,
    Chest: trunk && nz > 0.05 && v > 0.705 && v < 0.815 && z > -0.02,
    Core: trunk && nz > 0.1 && v > 0.515 && v < 0.705 && u < 0.052,
    Obliques: trunk && v > 0.55 && v < 0.69 && u >= 0.052 && nz > -0.45,
    Glutes: (trunk || thigh) && nz < 0.15 && v > 0.465 && v < 0.565 && z < 0.012 && !(nxs < -0.75),
    'Lower Back': trunk && nz < -0.1 && v >= 0.565 && v < 0.665 && u < 0.05,
    Lats: trunk && nz < 0.25 && v >= 0.6 && v < 0.76 && u >= 0.035 && z < 0.02 && !(v > 0.7 && u < 0.055),
    'Upper Back': trunk && nz < 0 && v >= 0.665 && v < 0.79 && u < 0.085,
    Traps: trunk && v >= 0.79 && z < 0 && ny + -nz > 0.2,
    Quads: thigh && v > 0.305 && v < 0.515 && nz > -0.15 && !(inner && v > 0.36) && z > -0.028,
    Adductors: thigh && v > 0.36 && v < 0.5 && inner,
    Hamstrings: thigh && v > 0.3 && v < 0.475 && nz < 0,
    Calves: shin && v > 0.13 && v < 0.285 && nz < 0.1,
    Abductors: (trunk || thigh) && nxs > 0.35 && v > 0.475 && v < 0.575,
    'Hip Flexors': (trunk || thigh) && nz > 0.3 && v > 0.455 && v < 0.545 && u > 0.015,
    Tibialis: shin && v > 0.09 && v < 0.27 && nz > -0.1 && nxs > -0.35,
    Neck: v > 0.84 && v < 0.885 && u < 0.05,
  };
  const idx = MUSCLE_NAMES.findIndex((n) => A[n]);
  triMuscle[t] = idx;
}

// 每顶点肌群：从所属三角面里取多数（简单起见取第一个非 -1）
const vertexMuscle = new Int16Array(nDrawn).fill(-1);
for (let t = 0; t < triCount; t++) {
  if (triMuscle[t] < 0) continue;
  for (let k = 0; k < 3; k++) {
    const vi = indices[3 * t + k];
    if (vertexMuscle[vi] < 0) vertexMuscle[vi] = triMuscle[t];
  }
}
// 未命中的顶点给 -1（其余身体）

// ---------------- 写 GLB ----------------
const chunks = [];
let byteOffset = 0;
const addChunk = (bytes) => {
  const pad = (4 - (byteOffset % 4)) % 4;
  if (pad) { chunks.push(Buffer.alloc(pad)); byteOffset += pad; }
  const startOffset = byteOffset;
  chunks.push(bytes);
  byteOffset += bytes.byteLength;
  return { start: startOffset, length: bytes.byteLength };
};

const accessors = [];
const bufferViews = [];
const pushView = (bytes, target) => {
  const c = addChunk(bytes);
  bufferViews.push({ buffer: 0, byteOffset: c.start, byteLength: c.length, ...(target ? { target } : {}) });
  return bufferViews.length - 1;
};
const pushAccessor = (def) => { accessors.push({ bufferView: def.bv, componentType: def.ct, count: def.count, type: def.type, ...(def.min ? { min: def.min } : {}), ...(def.max ? { max: def.max } : {}), ...(def.normalized ? { normalized: true } : {}) }); return accessors.length - 1; };

const posMin = [Infinity, Infinity, Infinity], posMax = [-Infinity, -Infinity, -Infinity];
for (let i = 0; i < nDrawn; i++) for (let k = 0; k < 3; k++) {
  posMin[k] = Math.min(posMin[k], position[3 * i + k]);
  posMax[k] = Math.max(posMax[k], position[3 * i + k]);
}

const positionAcc = pushAccessor({
  bv: pushView(Buffer.from(position.buffer), 34962),
  ct: 5126, count: nDrawn, type: 'VEC3', min: posMin, max: posMax,
});
const normalAcc = pushAccessor({ bv: pushView(Buffer.from(normals.buffer), 34962), ct: 5126, count: nDrawn, type: 'VEC3' });
const uvAcc = pushAccessor({ bv: pushView(Buffer.from(uvArr.buffer), 34962), ct: 5126, count: nDrawn, type: 'VEC2' });
const jointsAcc = pushAccessor({ bv: pushView(Buffer.from(jointsAttr.buffer), 34962), ct: 5123, count: nDrawn, type: 'VEC4' });
const weightsAcc = pushAccessor({ bv: pushView(Buffer.from(weightsAttr.buffer), 34962), ct: 5126, count: nDrawn, type: 'VEC4' });
const indexAcc = pushAccessor({
  bv: pushView(Buffer.from(indices.buffer), 34963),
  ct: 5123, count: indices.length, type: 'SCALAR',
});

// 逆绑定矩阵（列主序）
const ibm = new Float32Array(boneNames.length * 16);
boneNames.forEach((name, i) => {
  const m = new THREE.Matrix4().compose(world[name].t, world[name].q, new THREE.Vector3(1, 1, 1)).invert();
  ibm.set(m.toArray(), i * 16);
});
const ibmAcc = pushAccessor({ bv: pushView(Buffer.from(ibm.buffer)), ct: 5126, count: boneNames.length, type: 'MAT4' });

// 贴图
const skinBytes = fs.readFileSync(skinPath);
const imageView = pushView(skinBytes);

// 节点
const nodes = [];
const nodeOf = new Map();
for (const name of boneNames) {
  nodeOf.set(name, nodes.length);
  nodes.push({ name });
}
for (const name of boneNames) {
  const n = nodes[nodeOf.get(name)];
  const p = parentOf(name);
  const wq = world[name].q;
  const pq = p ? world[p].q : new THREE.Quaternion();
  const localQ = pq.clone().invert().multiply(wq);
  const localT = p ? world[name].t.clone().sub(world[p].t).applyQuaternion(pq.clone().invert()) : world[name].t.clone();
  n.translation = localT.toArray().map((v) => +v.toFixed(6));
  n.rotation = [localQ.x, localQ.y, localQ.z, localQ.w].map((v) => +v.toFixed(6));
  const ch = children[name];
  if (ch?.length) n.children = ch.map((c) => nodeOf.get(c));
}
const rootIndex = nodeOf.get('hips');
const meshNodeIndex = nodes.length;
nodes.push({
  name: 'BodyMesh',
  mesh: 0,
  skin: 0,
});

const gltf = {
  asset: { version: '2.0', generator: 'ttf-to-glb (swim-teach POC)' },
  scene: 0,
  scenes: [{ nodes: [rootIndex, meshNodeIndex] }],
  nodes,
  meshes: [{
    name: 'Body',
    primitives: [{
      attributes: { POSITION: positionAcc, NORMAL: normalAcc, TEXCOORD_0: uvAcc, JOINTS_0: jointsAcc, WEIGHTS_0: weightsAcc },
      indices: indexAcc,
      material: 0,
    }],
  }],
  materials: [{
    name: 'Muscle',
    pbrMetallicRoughness: {
      baseColorTexture: { index: 0 },
      metallicFactor: 0.0,
      roughnessFactor: 0.85,
    },
    doubleSided: false,
  }],
  textures: [{ sampler: 0, source: 0 }],
  images: [{ bufferView: imageView, mimeType: 'image/jpeg' }],
  samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }],
  skins: [{
    joints: boneNames.map((n) => nodeOf.get(n)),
    inverseBindMatrices: ibmAcc,
    skeleton: rootIndex,
  }],
  buffers: [{ byteLength: 0 }],
  accessors,
  bufferViews,
};

function parentOf(name) {
  for (const p of Object.keys(children)) if (children[p].includes(name)) return p;
  return null;
}

// 组装
const bin = Buffer.concat(chunks);
gltf.buffers[0].byteLength = bin.length;
const jsonBuf = Buffer.from(JSON.stringify(gltf), 'utf8');
const jsonPad = Buffer.alloc((4 - (jsonBuf.length % 4)) % 4, 0x20);
const binPad = Buffer.alloc((4 - (bin.length % 4)) % 4);
const jsonChunk = Buffer.concat([jsonBuf, jsonPad]);
const binChunk = Buffer.concat([bin, binPad]);

const out = Buffer.alloc(12 + 8 + jsonChunk.length + 8 + binChunk.length);
out.writeUInt32LE(0x46546c67, 0);
out.writeUInt32LE(2, 4);
out.writeUInt32LE(out.length, 8);
out.writeUInt32LE(jsonChunk.length, 12);
out.writeUInt32LE(0x4e4f534a, 16);
jsonChunk.copy(out, 20);
const binStart = 20 + jsonChunk.length;
out.writeUInt32LE(binChunk.length, binStart);
out.writeUInt32LE(0x004e4942, binStart + 4);
binChunk.copy(out, binStart + 8);
fs.writeFileSync(outPath, out);

// 每顶点肌群 id 写出，供前端做高亮
const muscleOut = outPath.replace(/\.glb$/, '.muscles.json');
fs.writeFileSync(muscleOut, JSON.stringify({
  names: MUSCLE_NAMES,
  ids: Array.from(vertexMuscle),
}));
console.log(`✅ ${muscleOut}`);

console.log(`✅ ${outPath}`);
console.log(`   顶点 ${nDrawn} / 三角 ${indices.length / 3} / 骨骼 ${boneNames.length}`);
console.log(`   尺寸: ${(out.length / 1024 / 1024).toFixed(2)} MB`);
console.log(`   包围盒 y[${posMin[1].toFixed(3)}, ${posMax[1].toFixed(3)}] x[${posMin[0].toFixed(3)}, ${posMax[0].toFixed(3)}] z[${posMin[2].toFixed(3)}, ${posMax[2].toFixed(3)}]`);
