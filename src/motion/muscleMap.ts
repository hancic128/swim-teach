import type { JointId } from '../rig/types';

/**
 * 关节 → 相关肌群（名称需与 anatomy-male.muscles.json 的 names 一致）。
 * 自动高亮时取当前阶段 focus 关节的并集。
 */
export const JOINT_MUSCLES: Partial<Record<JointId, string[]>> = {
  upperArmL: ['Side Delts', 'Front Delts', 'Rear Delts', 'Biceps', 'Triceps'],
  upperArmR: ['Side Delts', 'Front Delts', 'Rear Delts', 'Biceps', 'Triceps'],
  lowerArmL: ['Forearms', 'Biceps', 'Triceps'],
  lowerArmR: ['Forearms', 'Biceps', 'Triceps'],
  handL: ['Forearms'],
  handR: ['Forearms'],
  chest: ['Chest', 'Lats', 'Upper Back', 'Traps'],
  hips: ['Core', 'Obliques', 'Glutes', 'Hip Flexors', 'Abductors', 'Lower Back'],
  upperLegL: ['Quads', 'Adductors', 'Hamstrings', 'Glutes'],
  upperLegR: ['Quads', 'Adductors', 'Hamstrings', 'Glutes'],
  lowerLegL: ['Calves', 'Tibialis', 'Hamstrings'],
  lowerLegR: ['Calves', 'Tibialis', 'Hamstrings'],
  head: ['Neck'],
  footL: ['Tibialis'],
  footR: ['Tibialis'],
};

export function musclesForJoints(joints: JointId[]): string[] {
  const set = new Set<string>();
  for (const j of joints) for (const m of JOINT_MUSCLES[j] ?? []) set.add(m);
  return [...set];
}

export const MUSCLE_NAMES = [
  'Side Delts', 'Front Delts', 'Rear Delts', 'Biceps', 'Triceps', 'Forearms',
  'Chest', 'Core', 'Obliques', 'Glutes', 'Lower Back', 'Lats', 'Upper Back',
  'Traps', 'Quads', 'Adductors', 'Hamstrings', 'Calves', 'Abductors',
  'Hip Flexors', 'Tibialis', 'Neck',
];

/** 中文显示名（英文名保持与数据一致，界面上用中文标注） */
export const MUSCLE_LABELS: Record<string, string> = {
  'Side Delts': '三角肌中束',
  'Front Delts': '三角肌前束',
  'Rear Delts': '三角肌后束',
  Biceps: '肱二头肌',
  Triceps: '肱三头肌',
  Forearms: '前臂肌群',
  Chest: '胸大肌',
  Core: '腹直肌',
  Obliques: '腹斜肌',
  Glutes: '臀大肌',
  'Lower Back': '下背',
  Lats: '背阔肌',
  'Upper Back': '上背',
  Traps: '斜方肌',
  Quads: '股四头肌',
  Adductors: '内收肌',
  Hamstrings: '腘绳肌',
  Calves: '小腿三头肌',
  Abductors: '外展肌',
  'Hip Flexors': '髋屈肌',
  Tibialis: '胫骨前肌',
  Neck: '颈部肌群',
};
