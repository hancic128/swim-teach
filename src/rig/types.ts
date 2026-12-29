/**
 * 骨骼名归一化。
 *
 * three.js 的 GLTFLoader 会用 PropertyBinding.sanitizeNodeName 处理节点名，
 * 该函数会剥掉 `[ ] . : /` 并把空白换成 `_`。
 * 于是 Mixamo 的 `mixamorig:LeftArm` 加载后变成 `mixamorigLeftArm`，
 * Blender 导出的 `mixamorig_LeftArm` 又是一种。
 *
 * 结论：profile 里写「规范名」（如 mixamorig:LeftArm），
 * 查找时两边都归一化，就不受加载器改名影响。
 */
export function normalizeBoneName(name: string): string {
  return name.replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
}

/**
 * rig 层：把「资产骨骼」和「教学内容里的关节语义」解耦。
 *
 * 教学内容只使用规范关节名（JointId）与解剖自由度（DofName），
 * 具体落到哪个模型、用哪根局部轴、什么正负号，全部由 RigProfile 决定。
 * 这样换角色 / 加第二套模型 = 加一份 profile，内容与文案零改动。
 */

/** 规范关节（解剖意义） */
export type JointId =
  | 'hips' | 'spine' | 'chest' | 'neck' | 'head'
  | 'shoulderL' | 'upperArmL' | 'lowerArmL' | 'handL'
  | 'shoulderR' | 'upperArmR' | 'lowerArmR' | 'handR'
  | 'upperLegL' | 'lowerLegL' | 'footL'
  | 'upperLegR' | 'lowerLegR' | 'footR';

/** 解剖自由度（教学语义） */
export type DofName =
  | 'flex'    // 前屈 / 前摆
  | 'abduct'  // 侧举 / 侧摆
  | 'twist'   // 轴向自转
  | 'bend'    // 屈肘 / 屈膝
  | 'nod'     // 抬头低头
  | 'turn'    // 左右转头 / 转体
  | 'roll'    // 侧倾 / 滚转
  | 'toe';    // 脚尖勾绷

/**
 * 自由度 → 骨骼绑定姿态局部轴的映射。
 * - axis: 0/1/2 = 骨骼绑定姿态局部 X/Y/Z 轴
 * - sign: 正负号
 * - offset: 常量偏置（度）。让语义角以「解剖中立位」为 0，
 *          例如肩部的 abduct=0 表示「垂臂」而不是资产 T-pose 的水平位。
 */
export interface DofBinding {
  /** 骨骼绑定姿态局部轴的索引（0/1/2）；用 axisVec 时可不填 */
  axis?: 0 | 1 | 2;
  /** 任意轴向量（骨骼局部空间，未归一化也行）。用于「绕肢体长轴自转」这类轴不在 XYZ 上的情况 */
  axisVec?: [number, number, number];
  sign: 1 | -1;
  offset?: number;
}

/** 姿态：关节 → 自由度 → 角度（度） */
export type Pose = Partial<Record<JointId, Partial<Record<DofName, number>>>>;

export interface RigProfile {
  id: string;
  label: string;
  modelUrl: string;
  /** 规范关节 → glTF 节点名 */
  bones: Partial<Record<JointId, string>>;
  /** 规范关节 → 自由度绑定 */
  dof: Partial<Record<JointId, Partial<Record<DofName, DofBinding>>>>;
  /** 同关节多自由度的复合顺序（最外层在前） */
  order?: Partial<Record<JointId, DofName[]>>;
  /** 中文显示名 */
  display: Partial<Record<JointId, string>>;
  /** 把资产归一化进「教学基准空间」：Y 轴向上、面朝 +Z、脚底在原点 */
  normalize?: {
    rotationY?: number;
    position?: [number, number, number];
    scale?: number;
  };
  /** 资产出处与许可（生产环境必须填） */
  credit?: string;
  /** 肌群划分数据（每顶点一个肌群 id），可选 */
  musclesUrl?: string;
}

/** 参数定义：调节某个自由度，实时改变动作 */
export interface ParamDef {
  id: string;
  label: string;
  hint?: string;
  /** 作用于哪些关节 */
  joints: JointId[];
  /** 作用于哪个自由度 */
  dof: DofName;
  min: number;
  max: number;
  step: number;
  default: number;
  unit?: string;
}

export interface PoseKeyframe {
  t: number;
  label: string;
  pose: Pose;
}

export interface Phase {
  id: string;
  name: string;
  start: number;
  end: number;
  /** 这一阶段要讲的发力部位（规范关节名） */
  focus: JointId[];
  tip: string;
}

/**
 * 一个「常见错误」= 在正确动作上的覆写，而不是再写一遍全套关键帧。
 *  - paramOverrides: 复用已有的参数修饰器（如把「屈肘程度」压到 0.12 → 手臂伸直）
 *  - poseOverrides: 对指定关键帧的个别关节做绝对角度覆盖（按 label 匹配）
 */
export interface MistakeDef {
  id: string;
  name: string;
  desc: string;
  /** 这个错误最该看的关节 */
  region: JointId[];
  paramOverrides?: Record<string, number>;
  poseOverrides?: { label: string; pose: Pose }[];
}

export interface StrokeContent {
  id: string;
  name: string;
  subtitle?: string;
  duration: number;
  /** 循环说明 */
  loop?: boolean;
  keyframes: PoseKeyframe[];
  phases: Phase[];
  params: ParamDef[];
  /** 常见错误（用于正误对照） */
  mistakes?: MistakeDef[];
}
