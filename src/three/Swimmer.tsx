import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import { clone as cloneSkeleton } from 'three/examples/jsm/utils/SkeletonUtils.js';

import type { JointId, RigProfile, StrokeContent } from '../rig/types';
import { normalizeBoneName } from '../rig/types';
import { buildParamScales, sampleStroke } from '../motion/poseEngine';
import { musclesForJoints } from '../motion/muscleMap';
import { useApp } from '../store';
import { clock, emitClock } from '../runtime';

export interface BoneHandle {
  bone: THREE.Bone;
  bind: THREE.Quaternion;
}

const HL_COLOR = [1.0, 0.27, 0.22];
const BASE_COLOR = [1, 1, 1];

/**
 * 姿势驱动的骨骼模型。
 *
 * 关键点：
 *  · 骨骼的「绑定姿态局部旋转」在加载时抓一份快照（bind）
 *  · 每帧：采样时间轴 → 得到每个关节的增量四元数 Δ → bone.quaternion = bind * Δ
 *  · Δ 完全由内容数据驱动，没有任何美术资源依赖
 *  · 身体材质半透明（可调），并带顶点色通道用于肌群高亮
 */
export function Swimmer({
  profile,
  stroke,
  focus,
  onBones,
  paramOverrides,
  probe = true,
}: {
  profile: RigProfile;
  stroke: StrokeContent;
  focus: JointId[];
  onBones?: (map: Map<JointId, BoneHandle>) => void;
  /** 错误变体的参数覆写（优先级高于用户滑块） */
  paramOverrides?: Record<string, number>;
  /** 是否写入无头验证探针（对照时错误模型不写，避免互相覆盖） */
  probe?: boolean;
}) {
  const { scene } = useGLTF(profile.modelUrl);

  const model = useMemo(() => cloneSkeleton(scene), [scene]);
  const handles = useRef(new Map<JointId, BoneHandle>());
  const bound = useRef(false);
  const frames = useRef(0);
  const fpsWindow = useRef({ t: 0, fps: 0 });
  const world = new THREE.Vector3();

  const materials = useRef<THREE.MeshStandardMaterial[]>([]);
  const colorAttr = useRef<THREE.BufferAttribute | null>(null);
  const muscleIds = useRef<Int16Array | null>(null);
  const muscleNames = useRef<string[]>([]);
  const focusRef = useRef<JointId[]>(focus);
  focusRef.current = focus;
  const muscleVersion = useRef(0);

  // 材质：半透明 + 顶点色
  useEffect(() => {
    const mats: THREE.MeshStandardMaterial[] = [];
    model.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      // 每个实例用独立几何/材质，避免对照模式下两个模型互相影响顶点色和透明度
      mesh.geometry = mesh.geometry.clone();
      const m = (mesh.material as THREE.MeshStandardMaterial).clone();
      mesh.material = m;
      m.transparent = true;
      m.depthWrite = false;
      m.side = THREE.DoubleSide;
      m.opacity = useApp.getState().bodyOpacity;
      m.vertexColors = true;
      mesh.renderOrder = 1;
      mesh.frustumCulled = false;
      const g = mesh.geometry;
      if (!g.getAttribute('color')) {
        const arr = new Float32Array(g.getAttribute('position').count * 3).fill(1);
        g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
        colorAttr.current = g.getAttribute('color') as THREE.BufferAttribute;
      } else {
        colorAttr.current = g.getAttribute('color') as THREE.BufferAttribute;
      }
      mats.push(m);
    });
    materials.current = mats;
  }, [model]);

  // 透明度
  const bodyOpacity = useApp((s) => s.bodyOpacity);
  useEffect(() => {
    materials.current.forEach((m) => (m.opacity = bodyOpacity));
  }, [bodyOpacity, model]);

  // 肌群数据
  useEffect(() => {
    if (!profile.musclesUrl) return;
    let cancelled = false;
    fetch(profile.musclesUrl)
      .then((r) => r.json())
      .then((data: { names: string[]; ids: number[] }) => {
        if (cancelled) return;
        muscleNames.current = data.names;
        muscleIds.current = Int16Array.from(data.ids);
        muscleVersion.current += 1;
        paint();
      })
      .catch((e) => console.warn('[muscle] 加载失败', e));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile]);

  const muscleFilter = useApp((s) => s.muscleFilter);

  /** 按当前 focus / muscleFilter 重算顶点色 */
  function paint() {
    const attr = colorAttr.current;
    const ids = muscleIds.current;
    if (!attr || !ids) return;
    const filter = useApp.getState().muscleFilter;
    const active =
      filter === 'none'
        ? new Set<string>()
        : filter === 'auto'
          ? new Set(musclesForJoints(focusRef.current))
          : new Set([filter]);
    const idx = new Set<number>();
    muscleNames.current.forEach((n, i) => {
      if (active.has(n)) idx.add(i);
    });
    const arr = attr.array as Float32Array;
    for (let v = 0; v < attr.count; v++) {
      const on = idx.has(ids[v]);
      const c = on ? HL_COLOR : BASE_COLOR;
      arr[3 * v] = c[0];
      arr[3 * v + 1] = c[1];
      arr[3 * v + 2] = c[2];
    }
    attr.needsUpdate = true;
  }

  useEffect(() => {
    paint();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus, muscleFilter]);

  useEffect(() => {
    // 绑定
    const byName = new Map<string, THREE.Object3D>();
    model.traverse((o) => byName.set(normalizeBoneName(o.name), o));

    const missing: string[] = [];
    const map = new Map<JointId, BoneHandle>();
    for (const [joint, nodeName] of Object.entries(profile.bones) as [JointId, string][]) {
      const obj = byName.get(normalizeBoneName(nodeName));
      if (!obj) {
        missing.push(nodeName);
        console.warn(`[rig] 资产缺少骨骼 ${nodeName}（${joint}）`);
        continue;
      }
      map.set(joint, { bone: obj as THREE.Bone, bind: obj.quaternion.clone() });
    }
    handles.current = map;
    bound.current = true;
    onBones?.(map);

    const probe = (window as unknown as Record<string, unknown>).__poc as
      | { rig?: { found: string[]; missing: string[]; sceneNames: string[]; total: number } }
      | undefined;
    if (probe) {
      probe.rig = {
        found: [...map.keys()],
        missing,
        sceneNames: [...byName.keys()].slice(0, 80),
        total: byName.size,
      };
    }
  }, [model, profile, onBones]);

  useFrame((_, dt) => {
    if (!bound.current) return;
    const { playing, speed, params } = useApp.getState();

    if (playing) {
      clock.time = (clock.time + Math.min(dt, 0.1) * speed) % stroke.duration;
      emitClock(clock.time);
    }

    const scales = buildParamScales(stroke, { ...params, ...paramOverrides });
    const deltas = sampleStroke(stroke, clock.time, profile, scales);

    for (const [joint, h] of handles.current) {
      const d = deltas.get(joint);
      if (d) h.bone.quaternion.copy(h.bind).multiply(d);
      else h.bone.quaternion.copy(h.bind);
    }

    // FPS 统计 + 无头验证探针
    frames.current += 1;
    const w = fpsWindow.current;
    if (w.t === 0) w.t = performance.now();
    const now = performance.now();
    if (now - w.t >= 500) {
      w.fps = Math.round((frames.current * 1000) / (now - w.t));
      frames.current = 0;
      w.t = now;
      const el = document.getElementById('fps');
      if (el) el.textContent = String(w.fps);

      const probeObj = (window as unknown as Record<string, unknown>).__poc as
        | {
            fps?: number;
            ready?: boolean;
            joints?: Record<string, number[]>;
            time?: number;
            muscles?: { names: string[]; count: number };
          }
        | undefined;
      if (probeObj && probe) {
        probeObj.fps = w.fps;
        probeObj.ready = true;
        probeObj.time = clock.time;
        probeObj.muscles = { names: muscleNames.current, count: muscleIds.current?.length ?? 0 };
        const joints: Record<string, number[]> = {};
        for (const joint of ['upperArmL', 'lowerArmL', 'handL', 'upperArmR', 'head'] as JointId[]) {
          const h = handles.current.get(joint);
          if (!h) continue;
          h.bone.getWorldPosition(world);
          joints[joint] = [+world.x.toFixed(3), +world.y.toFixed(3), +world.z.toFixed(3)];
        }
        probeObj.joints = joints;
      }
    }
  });

  const n = profile.normalize ?? {};
  return (
    <group
      position={n.position ?? [0, 0, 0]}
      rotation={[0, ((n.rotationY ?? 0) * Math.PI) / 180, 0]}
      scale={n.scale ?? 1}
    >
      <primitive object={model} />
    </group>
  );
}
