import { create } from 'zustand';
import type { JointId } from './rig/types';
import { defaultProfileId } from './rig/profiles';

interface AppState {
  profileId: string;
  playing: boolean;
  speed: number;
  params: Record<string, number>;
  /** 当前选中的阶段 id */
  phaseId: string | null;
  /** 手动锁定要高亮的关节（null = 跟随阶段） */
  focusOverride: JointId[] | null;
  showLabels: boolean;
  showSkeleton: boolean;
  /** 身体（肌肉）材质透明度：1 = 实心，越小越"透视" */
  bodyOpacity: number;
  /** 肌群高亮：'auto' 跟随阶段重点关节；'none' 关闭；或具体肌群名 */
  muscleFilter: string;
  /** 正误对照：并排显示 正确 / 错误 */
  compare: boolean;
  mistakeId: string | null;

  setProfileId: (id: string) => void;
  setPlaying: (v: boolean) => void;
  togglePlay: () => void;
  setSpeed: (v: number) => void;
  setParam: (id: string, v: number) => void;
  setPhase: (id: string | null) => void;
  setFocusOverride: (j: JointId[] | null) => void;
  toggleLabels: () => void;
  toggleSkeleton: () => void;
  setBodyOpacity: (v: number) => void;
  setMuscleFilter: (v: string) => void;
  setCompare: (v: boolean) => void;
  setMistakeId: (v: string | null) => void;
}

export const useApp = create<AppState>((set) => ({
  profileId: defaultProfileId,
  playing: true,
  speed: 0.5,
  params: {},
  phaseId: null,
  focusOverride: null,
  showLabels: true,
  showSkeleton: false,
  bodyOpacity: 0.42,
  muscleFilter: 'auto',
  compare: false,
  mistakeId: null,

  setProfileId: (id) => set({ profileId: id }),
  setPlaying: (v) => set({ playing: v }),
  togglePlay: () => set((s) => ({ playing: !s.playing })),
  setSpeed: (v) => set({ speed: v }),
  setParam: (id, v) => set((s) => ({ params: { ...s.params, [id]: v } })),
  setPhase: (id) => set({ phaseId: id }),
  setFocusOverride: (j) => set({ focusOverride: j }),
  toggleLabels: () => set((s) => ({ showLabels: !s.showLabels })),
  toggleSkeleton: () => set((s) => ({ showSkeleton: !s.showSkeleton })),
  setBodyOpacity: (v) => set({ bodyOpacity: v }),
  setMuscleFilter: (v) => set({ muscleFilter: v }),
  setCompare: (v) => set({ compare: v }),
  setMistakeId: (v) => set({ mistakeId: v }),
}));
