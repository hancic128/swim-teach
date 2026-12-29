import { useRef } from 'react';
import * as THREE from 'three';
import { Html } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';

import type { JointId, RigProfile } from '../rig/types';
import type { BoneHandle } from './Swimmer';

/**
 * 关节高亮标记：在骨骼关节位置显示小球 + 中文标签。
 * 标签每帧跟随骨骼世界坐标（模型在动，标签必须跟着动）。
 */
export function JointMarkers({
  handles,
  focus,
  profile,
  visible,
}: {
  handles: Map<JointId, BoneHandle>;
  focus: JointId[];
  profile: RigProfile;
  visible: boolean;
}) {
  const refs = useRef(new Map<JointId, THREE.Group>());
  const world = new THREE.Vector3();

  useFrame(() => {
    for (const [joint, h] of handles) {
      const g = refs.current.get(joint);
      if (!g) continue;
      h.bone.getWorldPosition(world);
      g.position.copy(world);
    }
  });

  if (!visible || focus.length === 0) return null;

  return (
    <group>
      {focus.map((joint) => {
        const h = handles.get(joint);
        if (!h) return null;
        const name = profile.display?.[joint] ?? joint;
        return (
          <group key={joint} ref={(o) => { if (o) refs.current.set(joint, o); }}>
            <mesh>
              <sphereGeometry args={[0.035, 16, 16]} />
              <meshStandardMaterial
                color="#38bdf8"
                emissive="#0ea5e9"
                emissiveIntensity={1.6}
                roughness={0.3}
                depthTest={false}
              />
            </mesh>
            <mesh>
              <sphereGeometry args={[0.075, 16, 16]} />
              <meshBasicMaterial color="#38bdf8" transparent opacity={0.18} depthTest={false} />
            </mesh>
            <Html center distanceFactor={2.6} position={[0, 0.12, 0]} zIndexRange={[10, 0]}>
              <div className="joint-tag">{name}</div>
            </Html>
          </group>
        );
      })}
    </group>
  );
}
