import { useEffect, useRef, useState } from 'react';

import type { StrokeContent } from '../rig/types';
import { useApp } from '../store';
import { clock, VIEWS, viewRequest } from '../runtime';
import { MUSCLE_LABELS } from '../motion/muscleMap';
import { MUSCLE_NAMES } from '../motion/muscleMap';

const SPEEDS = [0.25, 0.5, 1];

/** 低频轮询时钟，把播放进度同步到 UI（不触发 3D 场景重渲染） */
function useClockTick(duration: number) {
  const [t, setT] = useState(0);
  useEffect(() => {
    let raf = 0;
    let last = 0;
    const loop = (now: number) => {
      if (now - last > 80) {
        last = now;
        setT(clock.time);
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [duration]);
  return t;
}

export function Controls({ stroke }: { stroke: StrokeContent }) {
  const t = useClockTick(stroke.duration);
  const { playing, speed, params, setParam, setSpeed, togglePlay, showLabels, toggleLabels, showSkeleton, toggleSkeleton, bodyOpacity, setBodyOpacity, muscleFilter, setMuscleFilter, compare, setCompare, mistakeId, setMistakeId } =
    useApp();
  const mistakes = stroke.mistakes ?? [];
  const mistake = mistakes.find((m) => m.id === mistakeId) ?? mistakes[0] ?? null;
  const activePhase = stroke.phases.find((p) => t >= p.start && t < p.end) ?? stroke.phases[0];
  const sliderRef = useRef<HTMLInputElement>(null);
  const dragging = useRef(false);

  // 拖动时间轴时暂停跟随，避免和播放互相打架
  useEffect(() => {
    if (dragging.current || !sliderRef.current) return;
    sliderRef.current.value = String(t);
  }, [t]);

  return (
    <div className="panel">
      <section className="block">
        <h3>动作阶段</h3>
        <div className="phases">
          {stroke.phases.map((p) => (
            <button
              key={p.id}
              className={`phase ${activePhase?.id === p.id ? 'active' : ''}`}
              onClick={() => {
                clock.time = p.start + 0.01;
              }}
            >
              <span className="phase-name">{p.name}</span>
              <span className="phase-time">
                {p.start.toFixed(1)}–{p.end.toFixed(1)}s
              </span>
            </button>
          ))}
        </div>
        {activePhase && (
          <p className="tip">
            <strong>{activePhase.name}</strong>：{activePhase.tip}
          </p>
        )}
      </section>

      <section className="block">
        <h3>播放</h3>
        <div className="row">
          <button className="btn primary" onClick={togglePlay}>
            {playing ? '⏸ 暂停' : '▶ 播放'}
          </button>
          {SPEEDS.map((s) => (
            <button
              key={s}
              className={`btn ${speed === s ? 'active' : ''}`}
              onClick={() => setSpeed(s)}
            >
              {s}×
            </button>
          ))}
          <label className="check">
            <input type="checkbox" checked={showLabels} onChange={toggleLabels} />
            关节标签
          </label>
          <label className="check">
            <input type="checkbox" checked={showSkeleton} onChange={toggleSkeleton} />
            骨架
          </label>
        </div>
        <div className="row small">
          <label htmlFor="opacity">身体透明度</label>
          <input
            id="opacity"
            className="slider"
            type="range"
            min={0.12}
            max={1}
            step={0.02}
            value={bodyOpacity}
            onChange={(e) => setBodyOpacity(Number(e.target.value))}
          />
          <span className="mono">{bodyOpacity.toFixed(2)}</span>
        </div>
        <div className="row small">
          <label htmlFor="muscle">肌群高亮</label>
          <select
            id="muscle"
            className="select"
            value={muscleFilter}
            onChange={(e) => setMuscleFilter(e.target.value)}
          >
            <option value="auto">自动（跟随阶段）</option>
            <option value="none">关闭</option>
            {MUSCLE_NAMES.map((n) => (
              <option key={n} value={n}>{MUSCLE_LABELS[n] ?? n}</option>
            ))}
          </select>
        </div>
        <input
          ref={sliderRef}
          className="slider"
          type="range"
          min={0}
          max={stroke.duration}
          step={0.01}
          defaultValue={0}
          onPointerDown={() => (dragging.current = true)}
          onPointerUp={() => (dragging.current = false)}
          onChange={(e) => {
            clock.time = Number(e.target.value);
          }}
        />
        <div className="row small">
          <span>时间</span>
          <span className="mono">{t.toFixed(2)}s / {stroke.duration.toFixed(1)}s</span>
        </div>
      </section>

      <section className="block">
        <h3>正误对照</h3>
        <div className="row">
          <label className="check" style={{ marginLeft: 0 }}>
            <input
              type="checkbox"
              checked={compare}
              disabled={mistakes.length === 0}
              onChange={(e) => {
                const on = e.target.checked;
                setCompare(on);
                if (on && !mistakeId && mistakes[0]) setMistakeId(mistakes[0].id);
              }}
            />
            并排对照（正确 vs 错误）
          </label>
        </div>
        <div className="row small" style={{ marginTop: 8 }}>
          <label htmlFor="mistake">错误类型</label>
          <select
            id="mistake"
            className="select"
            value={mistake?.id ?? ''}
            disabled={!compare || mistakes.length === 0}
            onChange={(e) => setMistakeId(e.target.value)}
          >
            {mistakes.map((m) => (
              <option key={m.id} value={m.id}>{m.name}</option>
            ))}
          </select>
        </div>
        {mistake && compare && <p className="tip"><strong>{mistake.name}</strong>：{mistake.desc}</p>}
      </section>

      <section className="block">
        <h3>机位</h3>
        <div className="row">
          {VIEWS.map((v) => (
            <button
              key={v.id}
              className="btn"
              onClick={() => {
                const k = compare ? 1.5 : 1;
                const cy = 0.95;
                viewRequest.position = [
                  v.position[0] * k,
                  cy + (v.position[1] - cy) * k,
                  v.position[2] * k,
                ];
              }}
            >
              {v.label}
            </button>
          ))}
        </div>
      </section>

      <section className="block">
        <h3>参数调节</h3>
        {stroke.params.map((p) => {
          const v = params[p.id] ?? p.default;
          return (
            <div key={p.id} className="param">
              <div className="row">
                <label htmlFor={`p-${p.id}`}>{p.label}</label>
                <span className="mono">{v.toFixed(2)}×</span>
              </div>
              <input
                id={`p-${p.id}`}
                className="slider"
                type="range"
                min={p.min}
                max={p.max}
                step={p.step}
                value={v}
                onChange={(e) => setParam(p.id, Number(e.target.value))}
              />
              {p.hint && <p className="hint">{p.hint}</p>}
            </div>
          );
        })}
      </section>
    </div>
  );
}
