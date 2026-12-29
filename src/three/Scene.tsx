import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls, Grid, Html } from '@react-three/drei';

import type { JointId, RigProfile, StrokeContent } from '../rig/types';
import { Swimmer, type BoneHandle } from './Swimmer';
import { JointMarkers } from './JointMarkers';
import { SkeletonOverlay } from './SkeletonOverlay';
import { applyMistake } from '../motion/mistake';
import { useApp } from '../store';
import { clock, viewRequest } from '../runtime';

/** 应用 UI 发出的预设机位请求（正面 / 侧面 / 俯视 / 3/4） */
function ViewSync() {
  const { camera, controls } = useThree();
  useFrame(() => {
    if (!viewRequest.position) return;
    camera.position.set(...viewRequest.position);
    const c = controls as unknown as { update?: () => void } | undefined;
    c?.update?.();
    viewRequest.position = null;
  });
  return null;
}

/**
 * 跟随时间轴推导「当前阶段」。
 * 注意：useFrame 只能在 <Canvas> 内部使用，所以这个组件必须放在 Canvas 里。
 */
function PhaseTracker({
  stroke,
  onChange,
}: {
  stroke: StrokeContent;
  onChange: (id: string | null) => void;
}) {
  const last = useRef<string | null>(null);

  useFrame(() => {
    const t = clock.time;
    const hit = stroke.phases.find((p) => t >= p.start && t < p.end);
    const id = hit?.id ?? null;
    if (id !== last.current) {
      last.current = id;
      onChange(id);
    }
  });
  return null;
}

const COMPARE_X = 0.62;

export function Scene({ profile, stroke }: { profile: RigProfile; stroke: StrokeContent }) {
  const [handles, setHandles] = useState<Map<JointId, BoneHandle>>(new Map());
  const [activePhaseId, setActivePhaseId] = useState<string | null>(stroke.phases[0]?.id ?? null);
  const showLabels = useApp((s) => s.showLabels);
  const showSkeleton = useApp((s) => s.showSkeleton);
  const compare = useApp((s) => s.compare);
  const mistakeId = useApp((s) => s.mistakeId);

  const phase = useMemo(
    () => stroke.phases.find((p) => p.id === activePhaseId) ?? stroke.phases[0],
    [stroke, activePhaseId],
  );
  const focus: JointId[] = phase?.focus ?? [];

  const mistakes = stroke.mistakes ?? [];
  const mistake = useMemo(
    () => mistakes.find((m) => m.id === mistakeId) ?? mistakes[0] ?? null,
    [mistakes, mistakeId],
  );

  /** 错误变体：正确动作 + 覆写 */
  const wrong = useMemo(() => {
    if (!compare || !mistake) return null;
    return applyMistake(stroke, mistake);
  }, [compare, mistake, stroke]);

  // 进入/退出对照时切换景别（并排需要更远）
  useEffect(() => {
    viewRequest.position = compare ? [0, 1.45, 4.4] : [1.7, 1.45, 2.3];
  }, [compare]);

  return (
    <Canvas
      shadows
      dpr={[1, 1.75]}
      camera={{ position: [1.7, 1.45, 2.3], fov: 38, near: 0.1, far: 100 }}
      gl={{ antialias: true, powerPreference: 'high-performance' }}
    >
      <color attach="background" args={['#0b1220']} />
      <fog attach="fog" args={['#0b1220', 6, 16]} />

      <hemisphereLight args={['#9ecbff', '#0b1220', 0.55]} />
      <directionalLight
        position={[2.5, 4, 3]}
        intensity={1.5}
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-camera-left={-4}
        shadow-camera-right={4}
        shadow-camera-top={3}
        shadow-camera-bottom={-1}
      />
      <directionalLight position={[-3, 2, -2]} intensity={0.35} color="#7dd3fc" />

      {/* 正确（单独时居中；对照时在左） */}
      <group position={wrong ? [-COMPARE_X, 0, 0] : [0, 0, 0]}>
        <Swimmer
          key="correct"
          profile={profile}
          stroke={stroke}
          focus={focus}
          onBones={setHandles}
        />
      </group>

      {wrong && mistake && (
        <>
          <group position={[COMPARE_X, 0, 0]}>
            <Swimmer
              key="wrong"
              profile={profile}
              stroke={wrong.stroke}
              focus={mistake.region}
              paramOverrides={wrong.paramOverrides}
              probe={false}
            />
          </group>
          <Html position={[-COMPARE_X, 2.08, 0]} center zIndexRange={[10, 0]}>
            <div className="cmp-tag ok">正确</div>
          </Html>
          <Html position={[COMPARE_X, 2.08, 0]} center zIndexRange={[10, 0]}>
            <div className="cmp-tag bad">错误：{mistake.name}</div>
          </Html>
        </>
      )}

      {!wrong && (
        <>
          <JointMarkers handles={handles} focus={focus} profile={profile} visible={showLabels} />
          <SkeletonOverlay handles={handles} visible={showSkeleton} focus={focus} />
        </>
      )}

      <PhaseTracker stroke={stroke} onChange={setActivePhaseId} />
      <ViewSync />

      <Grid
        position={[0, 0, 0]}
        args={[12, 12]}
        cellSize={0.5}
        cellThickness={0.5}
        cellColor="#1e3a5f"
        sectionSize={2}
        sectionThickness={1}
        sectionColor="#2563eb"
        fadeDistance={12}
        fadeStrength={1.4}
        infiniteGrid
      />

      <OrbitControls
        makeDefault
        target={[0, 0.95, 0]}
        minDistance={0.8}
        maxDistance={9}
        maxPolarAngle={Math.PI * 0.88}
        enableDamping
        dampingFactor={0.08}
      />
    </Canvas>
  );
}
