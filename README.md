# swim-teach · 3D 游泳教学网站

仓库：https://github.com/hancic128/swim-teach　·　线上：https://swim.hancic.site/

面向零基础/初级爱好者的 3D 交互游泳教学科普站。

**当前状态：端到端工程化 POC 已上线** → https://swim.hancic.site/
（自由泳划手单动作：3D 交互 + 半透明肌肉/骨架 + 肌群高亮 + 正误对照）

部署：产物同步进 `hancic-nginx/static/swim/`，打 tag → CI 构建镜像 → app-deploy 发到 bj/usa。
`pnpm deploy:static` 做「构建 + 同步」这一步。详见 [docs/DECISIONS.md](./docs/DECISIONS.md) §10。

## 技术栈（已锁定，实测通过）

| | |
|---|---|
| 框架 | React 19.3 + Vite 8.4 + TypeScript 5.9 |
| 3D | three 0.188 + @react-three/fiber 9.8 + @react-three/drei 10.7 |
| 模型 | 解剖人体（肌肉纹理、无衣物、19 骨骼）+ 可选骨架叠加；来源 TalkToFit（MIT） |
| 状态 | zustand 5（只放低频 UI 状态；播放进度走模块级 clock） |
| 动作数据 | **姿势关键帧 JSON**（语义自由度 → 局部四元数），非烘焙动画 clip |

## 快速开始

```bash
pnpm install
pnpm dev                 # 开发（127.0.0.1:5173）
pnpm build               # 类型检查 + 构建
pnpm preview             # 预览产物（127.0.0.1:4173）
pnpm verify              # 无头自动验证（需 preview 已启动；截图存 .verify/）
                         # 换机器跑：node scripts/verify.mjs https://swim.hancic.site/
                         # 找不到 Chrome 时用 CHROME_PATH=/path/to/chrome 指定
pnpm fetch:assets        # （可选）从上游重新下载 rig + 纹理并转 GLB
pnpm deploy:static       # 构建并同步到 ../hancic-nginx/static/swim（发布第一步）
pnpm inspect:rig public/models/anatomy-male.glb   # 骨架探针
```

## 目录

```
src/
├─ content/strokes/*.json  纯数据：阶段 / 关键帧 / 参数 / 讲解（无资产依赖）
├─ motion/poseEngine.ts    语义自由度 → 局部四元数 → 时间轴插值（纯函数）
├─ rig/types.ts            JointId / DofName / RigProfile / Pose 类型
├─ rig/profiles.ts         RigProfile：规范关节 → 资产骨骼名 + 局部轴 + 符号 + 偏置
├─ three/                  Scene / Swimmer（bind*Δ）/ JointMarkers
├─ ui/Controls.tsx         阶段按钮 / 时间轴 / 参数滑块 / 机位
├─ runtime.ts              热路径 clock + 机位请求
└─ store.ts                zustand UI 状态
scripts/
├─ inspect-rig.mjs         GLB 骨架探针（算绑定姿态世界轴，写姿势数据用）
├─ ttf-to-glb.mjs          TalktoFit rig（TTF1）→ GLB 转换器 + 肌群划分
├─ fetch-assets.sh         （可选）重新下载上游 rig + 纹理
├─ deploy-static.sh        构建 + 同步到 hancic-nginx 静态目录
└─ verify.mjs              CDP 驱动无头 Chrome 的自动验证（可指定任意 URL）
```

## 核心设计

- **动作 = 姿势数据**：只存关键姿势（关节的解剖自由度角度），运行时插值。
  分解播放=跳姿势，参数滑块=改角度，错误对比=两套数据。
- **RigProfile 中间层**：教学内容只引用规范关节（`upperArmL`/`elbow`…）与语义自由度
  （`flex`/`abduct`/`twist`/`bend`…），落到具体资产的骨骼名/局部轴/符号/偏置全在 profile 里。
  换角色 = 加一份 profile，内容不动。
- **骨骼名归一化查找**：three 的 GLTFLoader 会把 `mixamorig:LeftArm` 改成 `mixamorigLeftArm`，
  查找时两边归一化。

## 模型与许可

默认资产 `public/models/anatomy-male.glb` 由
[TalktoFit 3D Exercises](https://github.com/cihataykas/talktofit-3d-exercises) 的人体 rig + 肌肉纹理转换而来
（MIT，Copyright (c) 2026 Mustafa Cihat Aykaş），转换脚本 `scripts/ttf-to-glb.mjs`。
署名与许可全文见 [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md)。

## 文档

- [docs/DECISIONS.md](./docs/DECISIONS.md) —— 选型结论、POC 验证结果、踩坑清单
- [PROJECT_BRIEF.md](./PROJECT_BRIEF.md) —— 原始需求与路线图（部分结论已过时，以 DECISIONS 为准）

## 发布

```
pnpm deploy:static
→ 到 ../hancic-nginx：git add -A && git commit && git tag vX.Y.Z && git push origin main vX.Y.Z
→ CI 构建镜像 → app-deploy 部署到 bj/usa → https://swim.hancic.site/
```

nginx vhost 在 `hancic-nginx/templates/site.conf.template`（`swim.hancic.site` 段）。
DNS：DNSPod A 记录 `swim → 49.232.168.161`。
