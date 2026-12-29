/**
 * 运行时热路径状态。
 * 刻意不放进 React state —— 每帧 setState 会把渲染帧率拖垮。
 * 3D 循环直接读写这里；UI 用低频轮询读取。
 */
export const clock = {
  time: 0,
  duration: 1,
};

export type ClockListener = (t: number) => void;
const listeners = new Set<ClockListener>();

export function onClock(fn: ClockListener) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function emitClock(t: number) {
  listeners.forEach((fn) => fn(t));
}

/** 预设机位请求：UI 写入，3D 循环消费并清空 */
export const viewRequest: { position: [number, number, number] | null } = { position: null };

export const VIEWS: { id: string; label: string; position: [number, number, number] }[] = [
  { id: 'three-quarter', label: '3/4 视角', position: [1.7, 1.45, 2.3] },
  { id: 'front', label: '正面', position: [0, 1.25, 3.0] },
  { id: 'side', label: '侧面', position: [3.0, 1.25, 0] },
  { id: 'top', label: '俯视', position: [0, 3.2, 1.2] },
];
