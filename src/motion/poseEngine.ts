import * as THREE from 'three';
import type { DofName, JointId, Pose, RigProfile, StrokeContent } from '../rig/types';

const D2R = Math.PI / 180;
const AXES: THREE.Vector3[] = [
  new THREE.Vector3(1, 0, 0),
  new THREE.Vector3(0, 1, 0),
  new THREE.Vector3(0, 0, 1),
];

const IDENT = new THREE.Quaternion();

/** 参数值 → 「关节|自由度」的倍率表 */
export function buildParamScales(
  stroke: StrokeContent,
  values: Record<string, number>,
): Map<string, number> {
  const scales = new Map<string, number>();
  for (const p of stroke.params) {
    const v = values[p.id] ?? p.default;
    for (const j of p.joints) scales.set(`${j}|${p.dof}`, v);
  }
  return scales;
}

/**
 * 把一个关节的语义姿态角，换算成「绑定姿态局部空间的增量四元数」。
 *
 * 关键点：
 *  · 每个自由度有 (axis, sign, offset)，offset 让语义角以解剖中立位为 0
 *  · 复合顺序由 profile.order 决定，最外层在前（自转 → 前摆 → 侧举）
 *  · 增量叠加在绑定姿态之上：最终局部旋转 = bindLocal * Δ
 */
export function jointDelta(
  joint: JointId,
  angles: Partial<Record<DofName, number>>,
  profile: RigProfile,
  scales?: Map<string, number>,
): THREE.Quaternion {
  const bindings = profile.dof?.[joint];
  if (!bindings) return IDENT.clone();

  const order = (profile.order?.[joint] ?? Object.keys(bindings)) as DofName[];
  const present = Object.keys(angles) as DofName[];
  const names = [...new Set([...order, ...present])]
    .filter((n) => angles[n] !== undefined && bindings[n]);

  const q = new THREE.Quaternion();
  for (const name of names) {
    const b = bindings[name]!;
    const scale = scales?.get(`${joint}|${name}`) ?? 1;
    const semantic = (angles[name] ?? 0) * scale;
    const localAngle = (b.sign * semantic + (b.offset ?? 0)) * D2R;
    const axis = b.axisVec
      ? new THREE.Vector3(...b.axisVec).normalize()
      : AXES[b.axis ?? 0];
    const dq = new THREE.Quaternion().setFromAxisAngle(axis, localAngle);
    q.multiply(dq); // 越靠前越外层
  }
  return q;
}

/** 整份姿态 → 关节增量四元数表 */
export function poseToDeltas(
  pose: Pose,
  profile: RigProfile,
  scales?: Map<string, number>,
): Map<JointId, THREE.Quaternion> {
  const out = new Map<JointId, THREE.Quaternion>();
  for (const [joint, angles] of Object.entries(pose) as [JointId, Partial<Record<DofName, number>>][]) {
    if (!angles) continue;
    out.set(joint, jointDelta(joint, angles, profile, scales));
  }
  return out;
}

const easeInOut = (u: number) => (u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2);

/**
 * 时间轴采样：在相邻关键帧之间做四元数插值。
 * 姿势数据是纯数据，采样是纯函数 → 可在 Node 里单测、可被内容页复用。
 */
export function sampleStroke(
  stroke: StrokeContent,
  t: number,
  profile: RigProfile,
  scales?: Map<string, number>,
): Map<JointId, THREE.Quaternion> {
  const duration = stroke.duration || 1;
  const time = ((t % duration) + duration) % duration;

  const kfs = [...stroke.keyframes].sort((a, b) => a.t - b.t);
  let i = 0;
  while (i < kfs.length - 1 && kfs[i + 1].t <= time) i++;
  const a = kfs[i];
  const b = kfs[Math.min(i + 1, kfs.length - 1)];

  const span = b.t - a.t;
  const u = span > 0 ? Math.min(1, Math.max(0, (time - a.t) / span)) : 0;
  const e = easeInOut(u);

  const da = poseToDeltas(a.pose, profile, scales);
  const db = poseToDeltas(b.pose, profile, scales);

  const out = new Map<JointId, THREE.Quaternion>();
  const joints = new Set<JointId>([...da.keys(), ...db.keys()]);
  for (const j of joints) {
    const qa = da.get(j) ?? IDENT;
    const qb = db.get(j) ?? IDENT;
    const q = qa.clone().slerp(qb, e);
    out.set(j, q);
  }
  return out;
}
