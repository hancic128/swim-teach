import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import App from './App';
import './styles.css';
import { clock, viewRequest } from './runtime';
import { useApp } from './store';

// 无头验证用的探针（scripts/verify.mjs 读取）
(window as unknown as Record<string, unknown>).__poc = {
  ready: false,
  fps: 0,
  time: 0,
  joints: {},
  errors: [] as string[],
  setTime: (t: number) => {
    clock.time = t;
  },
  setView: (position: [number, number, number]) => {
    viewRequest.position = position;
  },
  setParam: (id: string, v: number) => {
    useApp.getState().setParam(id, v);
  },
  setPlaying: (v: boolean) => {
    useApp.getState().setPlaying(v);
  },
  setSkeleton: (v: boolean) => {
    useApp.setState({ showSkeleton: v });
  },
  setLabels: (v: boolean) => {
    useApp.setState({ showLabels: v });
  },
  setOpacity: (v: number) => {
    useApp.setState({ bodyOpacity: v });
  },
  setMuscleFilter: (v: string) => {
    useApp.setState({ muscleFilter: v });
  },
  setCompare: (v: boolean) => {
    useApp.setState({ compare: v });
  },
  setMistake: (id: string) => {
    useApp.setState({ mistakeId: id });
  },
};

window.addEventListener('error', (e) => {
  const probe = (window as unknown as Record<string, unknown>).__poc as { errors: string[] };
  probe.errors.push(String(e.message));
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
