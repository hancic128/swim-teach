import type { RigProfile } from './types';

/**
 * Mixamo 标准骨架（three.js 示例 Soldier.glb 实测）。
 *
 * 实测数据（scripts/inspect-rig.mjs 输出）：
 *   · 身高 1.83m，根节点 scale 0.01 + rotX(-90°)，资产原始为「厘米制 + Z 轴朝上」
 *   · 绑定姿态 = 干净的 T-pose（左手在 x=-0.68, y=1.48）
 *   · 角色面朝世界 -Z（脚尖在 z=-0.13）
 *   · 左臂局部轴（世界系）：X=上、Y=朝角色左侧、Z=朝角色背后
 *   · 右臂局部轴（世界系）：X=上、Y=朝角色右侧、Z=朝角色前方   ← 与左臂镜像
 *   · 双腿局部轴不镜像：X=世界-X、Y=沿腿向下、Z=朝角色背后
 *
 * 下面的 sign 全部由上面这组实测数据推导而来，不是拍脑袋。
 */
export const mixamoSoldier: RigProfile = {
  id: 'mixamo-soldier',
  label: 'Mixamo 标准骨架（示例模型）',
  modelUrl: '/models/Soldier.glb',
  credit: 'three.js examples / Mixamo —— 仅用于 POC 验证，正式资产需替换为 CC0 模型',

  bones: {
    hips: 'mixamorig:Hips',
    spine: 'mixamorig:Spine',
    chest: 'mixamorig:Spine2',
    neck: 'mixamorig:Neck',
    head: 'mixamorig:Head',
    shoulderL: 'mixamorig:LeftShoulder',
    upperArmL: 'mixamorig:LeftArm',
    lowerArmL: 'mixamorig:LeftForeArm',
    handL: 'mixamorig:LeftHand',
    shoulderR: 'mixamorig:RightShoulder',
    upperArmR: 'mixamorig:RightArm',
    lowerArmR: 'mixamorig:RightForeArm',
    handR: 'mixamorig:RightHand',
    upperLegL: 'mixamorig:LeftUpLeg',
    lowerLegL: 'mixamorig:LeftLeg',
    footL: 'mixamorig:LeftFoot',
    upperLegR: 'mixamorig:RightUpLeg',
    lowerLegR: 'mixamorig:RightLeg',
    footR: 'mixamorig:RightFoot',
  },

  display: {
    hips: '髋部', spine: '腰部', chest: '胸部', neck: '颈部', head: '头部',
    shoulderL: '左肩', upperArmL: '左上臂', lowerArmL: '左小臂', handL: '左手',
    shoulderR: '右肩', upperArmR: '右上臂', lowerArmR: '右小臂', handR: '右手',
    upperLegL: '左大腿', lowerLegL: '左小腿', footL: '左脚',
    upperLegR: '右大腿', lowerLegR: '右小腿', footR: '右脚',
  },

  // ---- 躯干：局部轴 X=世界-X、Y=上、Z=世界-Z；角色面朝 -Z，角色右侧为 +X ----
  dof: {
    hips: { roll: { axis: 2, sign: 1 }, turn: { axis: 1, sign: -1 }, bend: { axis: 0, sign: 1 } },
    spine: { roll: { axis: 2, sign: 1 }, turn: { axis: 1, sign: -1 }, bend: { axis: 0, sign: 1 } },
    chest: { roll: { axis: 2, sign: 1 }, turn: { axis: 1, sign: -1 }, bend: { axis: 0, sign: 1 } },
    neck: { roll: { axis: 2, sign: 1 }, turn: { axis: 1, sign: -1 }, nod: { axis: 0, sign: 1 } },
    head: { roll: { axis: 2, sign: 1 }, turn: { axis: 1, sign: -1 }, nod: { axis: 0, sign: 1 } },

    // ---- 左臂：局部 X=上、Y=角色左侧(手臂长轴)、Z=角色背后 ----
    //   abduct: 绕局部 Z 侧举；0=垂臂、90=水平
    //   flex:   绕局部 Y（世界左右轴）前后摆；正值=向前摆
    //   twist:  绕手臂长轴（局部 Y）自转
    //   注意：Mixamo 的 LeftShoulder 是锁骨、LeftArm 才是上臂（肱骨），
    //   所以手臂动作只加在 upperArm 上，加在 shoulder 上会绕两圈。
    upperArmL: { abduct: { axis: 2, sign: -1, offset: 90 }, flex: { axis: 1, sign: -1 }, twist: { axis: 1, sign: 1 } },
    // 肘屈曲轴 = 上臂局部 Z（T-pose 中指向角色前后方向，掌朝下时手向上抬）
    // 局部 X 是绕手臂长轴 → 那是自转，不是屈肘
    lowerArmL: { bend: { axis: 2, sign: -1 } },
    handL: { bend: { axis: 2, sign: -1 } },

    // ---- 右臂：局部 X=上、Y=角色右侧、Z=角色前方（与左臂镜像） ----
    upperArmR: { abduct: { axis: 2, sign: -1, offset: 90 }, flex: { axis: 1, sign: 1 }, twist: { axis: 1, sign: -1 } },
    lowerArmR: { bend: { axis: 2, sign: -1 } },
    handR: { bend: { axis: 2, sign: -1 } },

    // ---- 腿：局部 X=世界-X、Y=沿腿向下、Z=角色背后（左右不镜像） ----
    upperLegL: { flex: { axis: 0, sign: -1 }, abduct: { axis: 2, sign: -1 }, twist: { axis: 1, sign: 1 } },
    lowerLegL: { bend: { axis: 0, sign: 1 } },
    footL: { toe: { axis: 0, sign: -1 } },
    upperLegR: { flex: { axis: 0, sign: -1 }, abduct: { axis: 2, sign: 1 }, twist: { axis: 1, sign: 1 } },
    lowerLegR: { bend: { axis: 0, sign: 1 } },
    footR: { toe: { axis: 0, sign: -1 } },
  },

  // 复合顺序：最外层在前（先 twist 自转，再 flex 前摆，最后 abduct 侧举）
  order: {
    // flex 在前 = 最外层：先 twist 自转，再 abduct 侧举，最后 flex 前摆
    upperArmL: ['flex', 'abduct', 'twist'],
    upperArmR: ['flex', 'abduct', 'twist'],
    hips: ['roll', 'turn', 'bend'],
    spine: ['roll', 'turn', 'bend'],
    chest: ['roll', 'turn', 'bend'],
    neck: ['roll', 'turn', 'nod'],
    head: ['roll', 'turn', 'nod'],
  },

  // 资产原始朝 -Z，绕 Y 转 180° 后统一朝 +Z
  normalize: { rotationY: 180, position: [0, 0, 0], scale: 1 },
};


/**
 * 解剖人体（TalktoFit 3D 的身体 rig 转成的 GLB）。
 *
 * 来源：https://github.com/cihataykas/talktofit-3d-exercises （MIT，Copyright (c) 2026 Mustafa Cihat Aykaş）
 * 经过 scripts/ttf-to-glb.mjs 转为标准 GLB：肌肉纹理、40k 顶点、19 骨骼。
 *
 * 实测（scripts/inspect-rig.mjs）：
 *   · 身高 1.82m，**静止姿态是手臂自然下垂的 A-pose**（不是 T-pose）
 *   · 所有骨骼静止旋转 = 单位四元数，局部轴即世界轴（X 向右、Y 向上、Z 向前）
 *   · 角色面朝 +Z（无需翻转）
 *   · 手臂自然微微外展约 21°
 *
 * 因为静止轴就是世界轴，DOF 映射比 Mixamo 简单得多，也没有骨架级偏置。
 */
export const anatomyMale: RigProfile = {
  id: 'anatomy-male',
  label: '解剖人体（肌肉纹理）',
  modelUrl: '/models/anatomy-male.glb',
  musclesUrl: '/models/anatomy-male.muscles.json',
  credit:
    'Body rig & skin from TalktoFit 3D Exercises (MIT, Copyright (c) 2026 Mustafa Cihat Aykaş), converted to GLB',

  bones: {
    hips: 'hips',
    chest: 'chest',
    head: 'head',
    upperArmL: 'upperArmL',
    lowerArmL: 'lowerArmL',
    handL: 'handL',
    upperArmR: 'upperArmR',
    lowerArmR: 'lowerArmR',
    handR: 'handR',
    upperLegL: 'upperLegL',
    lowerLegL: 'lowerLegL',
    footL: 'footL',
    upperLegR: 'upperLegR',
    lowerLegR: 'lowerLegR',
    footR: 'footR',
  },

  display: {
    hips: '髋部', chest: '胸部', head: '头部',
    upperArmL: '左上臂', lowerArmL: '左小臂', handL: '左手',
    upperArmR: '右上臂', lowerArmR: '右小臂', handR: '右手',
    upperLegL: '左大腿', lowerLegL: '左小腿', footL: '左脚',
    upperLegR: '右大腿', lowerLegR: '右小腿', footR: '右脚',
  },

  // 局部轴 = 世界轴（X 右、Y 上、Z 前）。角色面朝 +Z，角色右侧为 -X。
  dof: {
    // 躯干：前屈 = 绕 X 正转（上方向 +Z 倒）；右转 = 绕 Y 负转；侧倾 = 绕 Z 正转（向 -X）
    hips: { roll: { axis: 2, sign: 1 }, turn: { axis: 1, sign: 1 }, bend: { axis: 0, sign: 1 } },
    chest: { roll: { axis: 2, sign: 1 }, turn: { axis: 1, sign: 1 }, bend: { axis: 0, sign: 1 } },
    head: { roll: { axis: 2, sign: 1 }, turn: { axis: 1, sign: 1 }, nod: { axis: 0, sign: 1 } },

    // 上臂（静止下垂）：前摆 = 绕 X 负转；侧举 = 绕 Z（左臂向 +X 为正、右臂向 -X 为负）；自转 = 绕 Y
    // 手臂静止时长轴 ≈ (0.37,-0.93,-0.04)（略外展），twist 必须绕真实长轴而不是世界 Y
    upperArmL: { flex: { axis: 0, sign: -1 }, abduct: { axis: 2, sign: 1 }, twist: { axisVec: [0.37, -0.93, -0.04], sign: 1 } },
    lowerArmL: { bend: { axis: 0, sign: -1 } },
    handL: { bend: { axis: 0, sign: -1 } },

    upperArmR: { flex: { axis: 0, sign: -1 }, abduct: { axis: 2, sign: -1 }, twist: { axisVec: [-0.37, -0.93, -0.04], sign: -1 } },
    lowerArmR: { bend: { axis: 0, sign: -1 } },
    handR: { bend: { axis: 0, sign: -1 } },

    // 腿（静止直立）：前抬 = 绕 X 负转；侧抬左右符号相反；屈膝 = 绕 X 正转（脚向后）
    upperLegL: { flex: { axis: 0, sign: -1 }, abduct: { axis: 2, sign: 1 }, twist: { axis: 1, sign: 1 } },
    lowerLegL: { bend: { axis: 0, sign: 1 } },
    footL: { toe: { axis: 0, sign: -1 } },

    upperLegR: { flex: { axis: 0, sign: -1 }, abduct: { axis: 2, sign: -1 }, twist: { axis: 1, sign: -1 } },
    lowerLegR: { bend: { axis: 0, sign: 1 } },
    footR: { toe: { axis: 0, sign: -1 } },
  },

  // flex 在甲板外层：先 twist 自转，再 abduct，最后 flex 前摆
  order: {
    upperArmL: ['flex', 'abduct', 'twist'],
    upperArmR: ['flex', 'abduct', 'twist'],
  },

  // 资产本身已面朝 +Z、脚底在原点，无需归一化
  normalize: { rotationY: 0, position: [0, 0, 0], scale: 1 },
};

export const profiles: Record<string, RigProfile> = {
  [anatomyMale.id]: anatomyMale,
  [mixamoSoldier.id]: mixamoSoldier,
};

export const defaultProfileId = anatomyMale.id;
