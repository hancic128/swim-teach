import { useMemo } from 'react';

import { Scene } from './three/Scene';
import { Controls } from './ui/Controls';
import { profiles } from './rig/profiles';
import type { StrokeContent } from './rig/types';
import { useApp } from './store';
import freestylePoc from './content/strokes/freestyle.poc.json';

const stroke = freestylePoc as unknown as StrokeContent;

export default function App() {
  const profileId = useApp((s) => s.profileId);
  const profile = useMemo(() => profiles[profileId], [profileId]);

  return (
    <div className="app">
      <aside className="side">
        <header className="brand">
          <h1>游泳教学 · 3D 动作拆解</h1>
          <p className="sub">{stroke.name} · {stroke.subtitle}</p>
          <p className="meta">
            POC · 资产：<span className="mono">{profile.label}</span>
          </p>
        </header>
        <Controls stroke={stroke} />
        <footer className="foot">
          <span>FPS <b id="fps">–</b></span>
          <span className="mono">React 19 · R3F 9 · three 0.188</span>
        </footer>
      </aside>

      <main className="stage">
        <Scene profile={profile} stroke={stroke} />
        <div className="hintbar">拖拽旋转 · 滚轮缩放 · 右键平移</div>
      </main>
    </div>
  );
}
