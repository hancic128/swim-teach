/**
 * 骨架探针 v2 —— 用 three.js 自己的数学计算，避免手写四元数/矩阵换算出错。
 *
 * 解析 GLB 的 JSON chunk → 还原节点树 → 计算每根骨骼的
 *   · 绑定姿态局部旋转
 *   · 绑定姿态世界朝向
 *   · 局部轴在世界空间的方向  ← 决定「语义关节角」怎么翻译成欧拉角
 *   · 世界位置
 *
 * 用法: node scripts/inspect-rig.mjs <file.glb> [关节名,逗号分隔]
 */
import fs from 'node:fs';
import * as THREE from 'three';

const file = process.argv[2];
if (!file) {
  console.error('用法: node scripts/inspect-rig.mjs <file.glb> [关节名,逗号分隔]');
  process.exit(1);
}
const buf = fs.readFileSync(file);

let off = 12;
let json = null;
const total = buf.readUInt32LE(8);
while (off < total) {
  const len = buf.readUInt32LE(off);
  const type = buf.readUInt32LE(off + 4);
  const data = buf.subarray(off + 8, off + 8 + len);
  if (type === 0x4e4f534a) json = JSON.parse(data.toString('utf8'));
  off += 8 + len + ((4 - (len % 4)) % 4);
}

const nodes = json.nodes;

// ---- 还原节点树为 three.Object3D ----
const roots = json.scenes[0].nodes ?? [];
const objOf = new Map(); // node index -> Object3D
nodes.forEach((n, i) => {
  const o = new THREE.Object3D();
  o.name = n.name ?? `node_${i}`;
  if (n.translation) o.position.fromArray(n.translation);
  if (n.rotation) o.quaternion.fromArray(n.rotation);
  if (n.scale) o.scale.fromArray(n.scale);
  objOf.set(i, o);
});
nodes.forEach((n, i) => {
  (n.children ?? []).forEach((c) => objOf.get(i).add(objOf.get(c)));
});
roots.forEach((r) => objOf.get(r).updateMatrixWorld(true));

const skin = json.skins[0];
const jointNames = skin.joints.map((j) => nodes[j].name);
const jointSet = new Set(jointNames);

const fmt = (v) => (Number.isFinite(v) ? (v >= 0 ? ' ' : '') + v.toFixed(2) : ' NaN');
const eulerDeg = (q) => {
  const e = new THREE.Euler().setFromQuaternion(q, 'XYZ');
  return [e.x, e.y, e.z].map((v) => Math.round((v * 180) / Math.PI * 10) / 10);
};
const AXES = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
const axisDir = (q, axis) => new THREE.Vector3(...AXES[axis]).applyQuaternion(q);
const V = (v) => [v.x, v.y, v.z].map(fmt).join(',');

console.log(`=== ${file} ===`);
console.log(`nodes=${nodes.length} meshes=${json.meshes.length} skins=${json.skins.length} animations=${(json.animations ?? []).length}`);

console.log('\n--- 根节点 / 缩放 / 朝向 ---');
roots.forEach((r) => {
  const n = nodes[r];
  const o = objOf.get(r);
  console.log(`root "${n.name}"  t=${JSON.stringify((n.translation ?? [0, 0, 0]).map((v) => +v.toFixed(4)))}` +
    ` r=${JSON.stringify((n.rotation ?? [0, 0, 0, 1]).map((v) => +v.toFixed(4)))}` +
    ` s=${JSON.stringify((n.scale ?? [1, 1, 1]).map((v) => +v.toFixed(4)))}` +
    ` → 世界尺度=${o.getWorldScale(new THREE.Vector3()).toArray().map((v) => +v.toFixed(4))}`);
});

let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
json.meshes.forEach((m) => m.primitives.forEach((pr) => {
  const acc = json.accessors[pr.attributes.POSITION];
  if (!acc?.min) return;
  for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], acc.min[i]); hi[i] = Math.max(hi[i], acc.max[i]); }
}));
console.log(`\nbbox(原始单位): x[${fmt(lo[0])},${fmt(hi[0])}] y[${fmt(lo[1])},${fmt(hi[1])}] z[${fmt(lo[2])},${fmt(hi[2])}]`);

console.log(`\n--- 骨骼清单 (${jointNames.length}) ---\n${jointNames.join(', ')}`);

const WANT = (process.argv[3] ?? '').split(',').filter(Boolean);
const list = WANT.length ? WANT : jointNames.filter((n) => /Hips|Spine|Shoulder|Arm|ForeArm|Leg|Foot|Head|Neck|Torso|Abdomen|Hand$/i.test(n));
console.log('\n骨名 | 局部EulerXYZ(°) | 世界位置 | 世界朝向EulerXYZ(°) | 局部轴在世界方向');
for (const name of list) {
  const idx = nodes.findIndex((n) => n.name === name);
  if (idx < 0) { console.log(`${name} —— 未找到`); continue; }
  const o = objOf.get(idx);
  const wq = o.getWorldQuaternion(new THREE.Quaternion());
  const wp = o.getWorldPosition(new THREE.Vector3());
  const local = eulerDeg(o.quaternion);
  const world = eulerDeg(wq);
  const ax = axisDir(wq, 'x'), ay = axisDir(wq, 'y'), az = axisDir(wq, 'z');
  console.log(
    `${name.padEnd(24)} | ${JSON.stringify(local).padEnd(20)} | (${fmt(wp.x)},${fmt(wp.y)},${fmt(wp.z)}) | ` +
    `${JSON.stringify(world).padEnd(20)} | X(${V(ax)}) Y(${V(ay)}) Z(${V(az)})`
  );
}

console.log('\n--- 骨骼层级（含世界坐标） ---');
function printTree(i, depth) {
  const o = objOf.get(i);
  const isJoint = jointSet.has(o.name);
  if (isJoint) {
    const wp = o.getWorldPosition(new THREE.Vector3());
    console.log('  '.repeat(depth) + `${o.name} @(${fmt(wp.x)},${fmt(wp.y)},${fmt(wp.z)})`);
  }
  (nodes[i].children ?? []).forEach((c) => printTree(c, isJoint ? depth + 1 : depth));
}
roots.forEach((r) => printTree(r, 0));

console.log('\n--- clips ---');
(json.animations ?? []).forEach((a) => {
  const paths = {};
  a.channels.forEach((c) => { paths[c.target.path] = (paths[c.target.path] ?? 0) + 1; });
  const dur = json.accessors[a.samplers[0].input].max?.[0] ?? 0;
  console.log(`${a.name.padEnd(12)} dur=${dur.toFixed(2)}s channels=${a.channels.length} ${JSON.stringify(paths)}`);
});
