import type { MistakeDef, Pose, StrokeContent } from '../rig/types';

/**
 * 把「正确动作 + 一个错误覆写」展开成一套可播放的动作数据。
 *
 * 错误不是复制整套关键帧，而是：
 *  1) poseOverrides —— 按关键帧 label 匹配，覆盖指定关节的某些自由度（深合并）
 *  2) paramOverrides —— 交给采样阶段的参数修饰器（与用户滑块同机制，错误值优先）
 */
export function applyMistake(
  stroke: StrokeContent,
  mistake: MistakeDef,
): { stroke: StrokeContent; paramOverrides: Record<string, number> } {
  const overridesByLabel = new Map<string, Pose>();
  for (const o of mistake.poseOverrides ?? []) overridesByLabel.set(o.label, o.pose);

  const merged = stroke.keyframes.map((kf) => {
    const override = overridesByLabel.get(kf.label);
    if (!override) return kf;
    const pose: Pose = { ...kf.pose };
    for (const [joint, angles] of Object.entries(override)) {
      pose[joint as keyof Pose] = { ...(pose[joint as keyof Pose] ?? {}), ...angles };
    }
    return { ...kf, pose };
  });

  return {
    stroke: { ...stroke, keyframes: merged },
    paramOverrides: mistake.paramOverrides ?? {},
  };
}
