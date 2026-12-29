import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';

import type { JointId } from '../rig/types';
import type { BoneHandle } from './Swimmer';

/** 规范关节的父子连接关系（用于画骨骼连线） */
const LINKS: [JointId, JointId][] = [
  ['hips', 'chest'],
  ['chest', 'head'],
  ['chest', 'upperArmL'], ['upperArmL', 'lowerArmL'], ['lowerArmL', 'handL'],
  ['chest', 'upperArmR'], ['upperArmR', 'lowerArmR'], ['lowerArmR', 'handR'],
  ['hips', 'upperLegL'], ['upperLegL', 'lowerLegL'], ['lowerLegL', 'footL'],
  ['hips', 'upperLegR'], ['upperLegR', 'lowerLegR'], ['lowerLegR', 'footR'],
];

const JOINTS: JointId[] = [
  'hips', 'chest', 'head',
  'upperArmL', 'lowerArmL', 'handL', 'upperArmR', 'lowerArmR', 'handR',
  'upperLegL', 'lowerLegL', 'footL', 'upperLegR', 'lowerLegR', 'footR',
];

const UP = new THREE.Vector3(0, 1, 0);
const a = new THREE.Vector3();
const b = new THREE.Vector3();
const mid = new THREE.Vector3();
const dir = new THREE.Vector3();

const makeMat = (color: string, emissive: string, opacity: number) =>
  new THREE.MeshStandardMaterial({
    color,
    emissive,
    emissiveIntensity: 0.8,
    roughness: 0.4,
    transparent: true,
    opacity,
    depthTest: false,
  });

/**
 * 骨头叠加：每帧取骨骼世界坐标，画半透明骨段 + 关节点。
 * focus 里的关节所连的骨段 / 关节点会用高亮色，其余保持半透明暗色。
 */
export function SkeletonOverlay({
  handles,
  visible,
  focus,
}: {
  handles: Map<JointId, BoneHandle>;
  visible: boolean;
  focus: JointId[];
}) {
  const segments = useRef<(THREE.Mesh | null)[]>([]);
  const dots = useRef<(THREE.Mesh | null)[]>([]);

  const mats = useMemo(() => {
    const dim = makeMat('#fbbf24', '#b45309', 0.45);
    const hot = makeMat('#22d3ee', '#0891b2', 0.95);
    return { dim, hot };
  }, []);

  const focusSet = new Set(focus);

  useFrame(() => {
    if (!visible) return;
    LINKS.forEach(([p, c], i) => {
      const mesh = segments.current[i];
      const hp = handles.get(p);
      const hc = handles.get(c);
      if (!mesh || !hp || !hc) return;
      hp.bone.getWorldPosition(a);
      hc.bone.getWorldPosition(b);
      mid.addVectors(a, b).multiplyScalar(0.5);
      dir.subVectors(b, a);
      const len = dir.length() || 0.001;
      mesh.position.copy(mid);
      mesh.quaternion.setFromUnitVectors(UP, dir.normalize());
      mesh.scale.set(1, len, 1);
      mesh.material = focusSet.has(p) || focusSet.has(c) ? mats.hot : mats.dim;
    });
    JOINTS.forEach((j, i) => {
      const dot = dots.current[i];
      const h = handles.get(j);
      if (!dot || !h) return;
      h.bone.getWorldPosition(dot.position);
      dot.material = focusSet.has(j) ? mats.hot : mats.dim;
    });
  });

  if (!visible) return null;

  return (
    <group>
      {LINKS.map(([p, c], i) => (
        <mesh
          key={`seg-${p}-${c}`}
          ref={(m) => { segments.current[i] = m; }}
          material={mats.dim}
          renderOrder={3}
        >
          <cylinderGeometry args={[0.012, 0.012, 1, 8]} />
        </mesh>
      ))}
      {JOINTS.map((j, i) => (
        <mesh
          key={`dot-${j}`}
          ref={(m) => { dots.current[i] = m; }}
          material={mats.dim}
          renderOrder={3}
        >
          <sphereGeometry args={[0.026, 12, 12]} />
        </mesh>
      ))}
    </group>
  );
}
