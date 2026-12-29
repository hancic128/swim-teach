# 技术选型与 POC 验证记录

> 状态：**最小 POC 已通过**。本文件是这次讨论 + 验证的结论沉淀，后续改动请追加。

---

## 1. 已确定的选型（2026-12-29 决策）

| 项 | 结论 | 依据 |
|---|---|---|
| 前端框架 | React 19.3 + Vite 8.4 + TypeScript 5.9 | Vite 8 与 plugin-react 6 的额外 peer 均为 optional |
| 3D 渲染 | three 0.188 + @react-three/fiber 9.8 + @react-three/drei 10.7 | R3F 9 要求 react >=19 <19.4，与上述版本自洽 |
| 状态 | zustand 5（只放低频 UI 状态） | 播放进度不进 React state（用模块级 clock + 低频轮询） |
| 动作数据 | **姿势关键帧 JSON 驱动**（非烘焙 clip） | 分解播放=跳姿势、参数=改角度、错误对比=两套表；美术只需摆姿势 |
| 角色风格 | 低模卡通 + 纯色块 | 体积小、关节清晰、无写实身体的内容风险 |
| POC 资产 | three.js 示例 `Soldier.glb`（Mixamo 标准骨架） | 49 根 `mixamorig:*` 骨骼、T-pose、4 个 clip |
| 内容/渲染 | 预渲染静态内容页 + 3D 增强（正式版） | POC 不实现，但数据层与渲染层已分离，预留了这条路径 |
| 部署 | 静态产物 + 自有服务器 Nginx | 尚未开始 |

## 2. POC 验证结果

验证脚本：`node scripts/verify.mjs`（CDP 驱动无头 Chrome，不依赖 puppeteer）。

| 检查项 | 结果 |
|---|---|
| 应用就绪（模型加载 + 渲染循环启动） | ✅ |
| 无 JS 运行时错误 | ✅ |
| 姿势引擎驱动骨骼：前伸→推水 handL 位移 | ✅ 0.52m（轨迹：前伸高+前 → 推水低+后，符合划手力学） |
| 肘部随之运动 | ✅ 0.26m |
| 头部不被手臂动作带飞 | ✅ 0.009m |
| **参数滑块实时改变动作**（划手幅度 1.0→1.4） | ✅ 同一时刻 handL 位移 0.70m |
| 两个预设机位可用（3/4、侧面） | ✅ 截图验证 |
| 关节标记球 + 中文标签跟随骨骼 | ✅ 截图验证 |

**结论**：交互内核的 4 个关键假设全部成立——(1) GLB+骨架能加载并被我方数据驱动；
(2) 姿势 JSON → 四元数 → 骨骼的链路可靠；(3) 参数滑块能实时改动作；(4) 关节高亮可跟随。

> ⚠️ 无头环境走 SwiftShader 软件渲染，fps 只有 3–4，**不代表真实 GPU 性能**。真实性能需在有 GPU 的机器上测。

## 3. 实测踩到的坑（资产管线必须写进 spec）

### 3.1 three 会改骨骼名（最关键）
`PropertyBinding.sanitizeNodeName` 会剥掉 `[ ] . : /` 并把空白换成 `_`。
→ **`mixamorig:LeftArm` 加载后变成 `mixamorigLeftArm`**。
对策：`normalizeBoneName()`（去非字母数字 + 小写）两边归一化后匹配；profile 里仍写规范名。
（three 0.188 的 `SkeletonUtils` 已改具名导出，并提供 `retarget/retargetClip` + `names` 映射，可作为后续跨骨架重定向的基础。）

### 3.2 资产单位与朝向不统一
Soldier.glb：原始 **厘米制 + Z 轴朝上**，根节点 `scale 0.01 + rotX -90°`，加载后世界空间里角色**面朝 -Z**。
→ RigProfile 需要 `normalize: { rotationY, position, scale }` 把资产拉进统一基准空间（Y 上、面朝 +Z、脚底在原点）。

### 3.3 绑定姿态（T-pose）≠ 教学基准（垂臂）
Mixamo 绑定是 T-pose（手臂水平）。教学姿势里"垂臂=0°"更自然。
→ DofBinding 的 `offset` 字段承载这个常量偏置（如 `abduct: { axis: 2, sign: -1, offset: 90 }`）。

### 3.4 左右肢体局部轴不一定镜像
实测：Mixamo 手臂左右镜像（LeftArm Y=(-1,0,0)/Z=(0,0,1)，RightArm Y=(1,0,0)/Z=(0,0,-1)），但**双腿左右不镜像**（两腿局部轴相同）。
→ 不能写通用镜像规则，必须**逐关节、逐侧写轴与符号**。

### 3.5 肘屈曲轴 = 上臂局部 Z，不是 X
T-pose 掌朝下时屈肘是"手向上抬"→ 绕角色前后轴（上臂局部 Z）。
局部 X 是绕手臂长轴 = 自转。
且肘屈曲轴要靠**上臂 twist** 转到侧面，手才能向下沉——所以复合顺序是
`['flex','abduct','twist']`（最外层在前），且 flex 轴是局部 Y。

### 3.6 姿势是「相对绑定姿态的增量」
最终局部旋转 = `bindLocal * Δ`。这样同一套语义关节角可以套到不同资产（配不同的 profile）。

### 3.7 三个"靠肉眼才发现"的实现坑
- `useFrame` 必须在 `<Canvas>` 内（我在 Canvas 外调用了它 → R3F 报错）
- `SkeletonUtils` 在 three 0.188 是具名导出 `clone`，不是 `SkeletonUtils.clone`
- 无头验证必须抓 console（`console.warn` 里才看得到"资产缺少骨骼"）

## 4. 架构分层（已验证可行）

```
内容层  src/content/strokes/*.json   纯数据，无资产依赖，可被预渲染/静态化复用
   ↓
引擎层  src/motion/poseEngine.ts     语义自由度 → 局部四元数 → 时间轴插值（纯函数）
   ↓
绑定层  src/rig/profiles.ts          RigProfile：规范关节 → 资产骨骼名 + 局部轴 + 符号 + 偏置
   ↓
渲染层  src/three/Swimmer.tsx        GLB 加载 / 骨骼快照 bind / 每帧 bind*Δ
```

**换角色/加第二套模型 = 加一份 RigProfile**，内容与文案不动。这正是 §1 选「姿势数据」的直接收益。

## 5. POC 尚未覆盖 / 下一步

- 姿势质量：目前是"教学示意级"占位数据（站立演示单侧划水循环），不是真实泳姿力学；需内容组精修。
- 参数验证只测了「划手幅度」；屈肘程度、身体转动幅度同类逻辑未单独断言。
- 无头验证只做了截图 + 坐标断言，没有做像素级/视觉回归。
- **真实 GPU 性能未测**（软件渲染 fps 无参考价值）；首屏时间、包体积（gzip 346KB）还需优化。
- 移动端布局、错误对照、仰泳/蝶泳资产、Blender 姿势导出管线、预渲染静态内容页、Nginx 部署——均未开始。

## 6. 运行方式

```bash
cd /root/repos/swim-teach
pnpm install
pnpm dev        # 开发
pnpm build      # 构建（tsc --noEmit + vite build）
pnpm preview    # 预览产物（127.0.0.1:4173）
node scripts/verify.mjs   # 无头自动验证（需 preview 已启动 + 本机 Chrome）
node scripts/inspect-rig.mjs public/models/Soldier.glb   # 骨架探针
```

截图产物在 `.verify/`。

---

## 7. 模型更新：从「穿衣服的 Soldier」到「解剖人体（肌肉 + 骨架）」

**需求变更（用户）**：模型不应穿衣服，应能直接看到肌肉和骨骼，效果参考
`https://github.com/cihataykas/talktofit-3d-exercises`。

### 7.1 选择了什么
- **替换 POC 默认资产**为 `public/models/anatomy-male.glb`（3.13MB）：
  40,485 顶点 / 43,517 三角 / 19 骨骼，**灰白肌肉纤维纹理，无衣物**，静止姿态即「手臂自然下垂的 A-pose」。
- **来源**：TalktoFit 3D Exercises 的 `body-palm-male.{json,bin}` + `skins/male.jpg`（**MIT**，
  Copyright (c) 2026 Mustafa Cihat Aykaş），用 `scripts/ttf-to-glb.mjs` 转成标准 GLB。
  署名见 [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md)。
- **新增「骨架」叠加层**（UI 开关）：用琥珀色线段连接关节，展示骨杠杆，
  补上了参考项目没有的「骨骼」层。
- 原 `mixamo-soldier` profile 保留作为第二种骨架的对照（证明 RigProfile 抽象真的跨资产）。

### 7.2 转换器做了什么（`scripts/ttf-to-glb.mjs`）
TTF1 自定义二进制 → 标准 glTF 2.0：
| TTF 数据 | 转换后 |
|---|---|
| `bind`（每影响 3 float + 权重） | 还原顶点静止位置；权重归一化；>4 影响取 top-4（实测最多 5） |
| `spans`/`bones`/`bind[3]` | `JOINTS_0`（uint16）/ `WEIGHTS_0` |
| `uv`（u16 归一化） | `TEXCOORD_0` |
| `indices` | 三角索引 |
| 关节中心（取自其 `rig.py`/`body.py` 的实测常量） | 骨骼静止位置 + 层级 + 逆绑定矩阵 |
| `body-palm-male.bin` 的骨骼名 | 重命名成解剖规范名（TTF 的 `L` 是负 x = 角色**右**手，容易搞反） |
| `male.jpg` | 内嵌 baseColor 贴图 |
| `spans` 中手部的局部轴数据 | 还原时按 `rig.py` 的 grip 公式变换回身体空间 |

### 7.3 转换踩的坑
1. **关节中心单位不统一**：`CENTRES`（髋/膝/踝/腰/颈）已是**米**；`rig.at`（肩/肘/腕）是
   **归一化系数 × 身高**。一开始全乘了身高 → hips 跑到 y=1.74，与网格对不上。
2. **权重影响数最多 5 个**，glTF 的 `JOINTS_0` 是 4 分量 → 取 top-4 并归一化。
3. **`JOINTS_0` 必须是整型**（UNSIGNED_BYTE/SHORT），写成 float 是不合法的 glTF。
4. **骨骼左右命名**：TTF 的 `L` 是负 x（角色右手）→ 转换时统一换成「角色解剖左右」。

### 7.4 新骨架的 DOF 映射（比 Mixamo 简单）
所有骨骼静止旋转 = 单位四元数 → **局部轴即世界轴**（X 右 / Y 上 / Z 前），角色面朝 +Z。
- 躯干：`flex→X-`、`turn→Y`、`roll→Z`
- 上臂（静止下垂）：`flex→X-`、`abduct→Z`（左 +/右 -）、`twist→绕手臂真实长轴`
- 肘：`bend→X-`；膝：`bend→X+`；脚：`toe→X-`

**新坑**：静止手臂约 21° 外展，所以「绕 Y 的 twist」不是纯自转，会甩动整条手臂
（左臂被甩到体侧、右臂向前，看起来不对称）。
→ 给 `DofBinding` 加了 **`axisVec`** 支持，把 twist 轴指到手臂真实长轴 `(±0.37,-0.93,-0.04)`。
修完后左右臂对称前伸。

### 7.5 验证
`node scripts/verify.mjs` 全部通过（同一套断言，换模型后未改）：
- 手位移 0.76m（前伸→推水）、肘 0.41m、头部 0.009m
- 参数滑块 1.0→1.4：手位移 0.94m
- 截图：`.verify/1-reach.png`、`.verify/2-catch.png`、`.verify/4-skeleton.png`（骨架叠加）

### 7.6 尚未做
- **肌群红色高亮**（参考项目的核心效果）还没做：需要「三角面 → 肌群」的分组数据
  （TTF 是从每个 clip 的 `faces` 数组来的，我们还没有游泳动作的肌群分组）。
  可选方案：(a) 复用其 `motions/muscles.py` 的区域算法；(b) 按骨骼影响/几何位置自己划肌群。
- 当前姿势仍是**占位级**（站立演示单侧划水循环），非真实泳姿力学。
- 模型只转了 male；female 资产同样可转（换参数）。
- 3.13MB 的 GLB 未压缩（纹理 0.75MB 可转 KTX2/WebP）；无头 fps 仍是软件渲染无参考价值。

---

## 8. 半透明 + 可高亮（肌肉 / 骨骼）

**需求（用户）**：肌肉/骨头半透明且可高亮。

### 8.1 实现
| 能力 | 实现 |
|---|---|
| 身体半透明 | 材质 `transparent + depthWrite=false + DoubleSide`，默认 `opacity 0.42`，UI 滑条 0.12–1 可调 |
| 肌肉高亮 | **顶点色**（`color` 属性）在「当前阶段 focus 关节 → 相关肌群」集合上染红；材质 `vertexColors=true` |
| 肌群划分 | 移植 TalktoFit `motions/muscles.py` 的几何区域算法到 `scripts/ttf-to-glb.mjs`，导出 `anatomy-male.muscles.json`（每顶点一个肌群 id）；22 个肌群，约 2 万顶点有归属 |
| 骨骼半透明 | 骨架叠加材质 `transparent opacity 0.45`、`depthTest=false`（可透视身体） |
| 骨骼高亮 | focus 关节相连的骨段 / 关节点用青色高亮（`0.95` 不透明），其余暗琥珀 |
| 可手动选 | 「肌群高亮」下拉：自动（跟随阶段）/ 关闭 / 22 个具体肌群（界面显示中文名） |

### 8.2 注意点
- 顶点色是**乘在 baseColor 纹理上**的，所以红色高亮仍保留肌肉纤维纹理（不是纯色块）。
- 半透明 + `depthWrite=false` 会失去自身深度遮挡，身体内部结构都能透出来——这是「透视」要的，
  但也是已知的视觉取舍（需要更精细效果时改用 backface + 分层渲染）。
- 手动选肌群时，所有同 id 顶点一起染红；自动模式取 focus 关节映射到的肌群并集
  （映射表在 `src/motion/muscleMap.ts`）。

### 8.3 验证
`node scripts/verify.mjs` 全部通过；截图：
`.verify/1-reach.png`（半透明身体 + 左臂/胸肌群红色高亮）、
`.verify/4-skeleton.png`（骨架叠加 + 青色高亮当前发力骨段）。

---

## 9. 正确 / 错误对照

### 9.1 数据模型（复用已有机制，不复制整套关键帧）
`StrokeContent.mistakes: MistakeDef[]`，每个错误只需写「覆写」：
```json
{
  "id": "straight-arm", "name": "划水时手臂伸直", "region": ["lowerArmL"],
  "paramOverrides": { "elbowBend": 0.12 }
}
{
  "id": "short-pull", "name": "推水不完整", "region": ["upperArmL"],
  "poseOverrides": [{ "label": "推水", "pose": { "upperArmL": { "flex": 45 }, "lowerArmL": { "bend": 70 } } }]
}
```
- `paramOverrides` 走**现有参数修饰器**（与用户滑块同一套），错误值优先级高于滑块；
- `poseOverrides` 按关键帧 `label` 匹配，对个别关节做绝对角覆盖（深合并）。
- `src/motion/mistake.ts` 的 `applyMistake()` 负责展开成可播放的动作。

### 9.2 三个 POC 错误
| id | 名称 | 机制 |
|---|---|---|
| `straight-arm` | 划水时手臂伸直 | 把 `elbowBend` 压到 0.12 |
| `no-roll` | 不转体 | 把 `bodyTwist` 压到 0 |
| `short-pull` | 推水不完整 | 覆写「推水」关键帧的 `upperArmL.flex` / `lowerArmL.bend` |

### 9.3 渲染 / UI
- 开关「并排对照」：左右两个 `Swimmer`，共用同一个 `clock`（同步播放），左正确右错误，
  各挂一个标签；错误侧用 `mistake.region` 做肌群高亮。
- 每个 `Swimmer` 实例**克隆自己的 geometry / material**（否则顶点色与透明度会互相串）。
- 错误模型 `probe={false}`，不写无头探针，避免覆盖正确模型的坐标读数。
- 进入对照模式时相机拉远到 `[0,1.45,4.4]`；机位按钮在对照时自动 ×1.5 距离。
- 错误描述文案显示在侧栏。

### 9.4 验证
`node scripts/verify.mjs` 全部通过；截图 `.verify/5-compare.png`（划水伸直）与
`.verify/5b-compare-short-pull.png`（推水不完整）。

---

## 10. 端到端工程化与部署（swim.hancic.site）

**状态：线上运行中** —— https://swim.hancic.site/ （单个动作：自由泳划手）

### 10.1 部署链路（沿用 hancic.site 现有基建）
```
swim-teach: pnpm build → dist/
  → cp 到 hancic-nginx/static/swim/（只带 anatomy-male.glb + muscles.json，剔除开发期对照模型）
  → hancic-nginx 打 tag（本次 v1.5.35）→ GitHub Actions：渲染配置 + nginx -t + 冒烟 → 构建镜像 → 触发 app-deploy
  → app-deploy：ghcr → ACR → SSH 到 bj/usa：docker compose pull && up -d
  → 健康检查 /healthz
```
- **nginx server 块**加在 `hancic-nginx/templates/site.conf.template`：`swim.hancic.site` root 指向
  `/usr/share/nginx/html/static/swim`，`/assets/` 一年 immutable，`.glb` 显式
  `model/gltf-binary`（基础镜像 mime.types 没有）并缓存一周，SPA fallback 到 index.html。
- 同步加了 `check-render.sh` 的 swim 断言、`home.hancic.site` 的应用卡片与健康探测映射。
- **DNS**：DNSPod A 记录 `swim → 49.232.168.161`（北京，与国内入口同机；DNSPod RecordId 2504876915）。
  通配证书 `*.hancic.site` 直接覆盖，无需单独签证书。
- 本地复现发布：`pnpm deploy:static`（= 构建 + 同步到 hancic-nginx/static/swim）。

### 10.2 发布时踩到的坑
- 第一次 tag 触发 CI 失败：不是配置问题，是 GitHub runner 的 443 端口被占
  （`failed to bind host port 0.0.0.0:443`）。用 `workflow_dispatch` 带 tag 重跑即成功。
- 本地 `nginx -t` 需临时去掉 `http2 on;`（本机 nginx 1.22 不支持该指令，生产镜像是 1.27）。

### 10.3 已验证（线上）
- DNS 解析正确；HTTPS 200；资源头正确（js: `application/javascript` + immutable；glb: `model/gltf-binary`）
- 用 CDP + 无头 Chrome 直接打线上地址跑完整验证：模型加载、骨骼驱动、参数滑块、无 JS 错误 ✅
- 截图见 `.verify/`

### 10.4 后续（非本 POC 范围）
- 内容页预渲染 / SEO、移动端适配、包体压缩（gzip 350KB + 模型 3.13MB）
- 姿势精修（目前是站立演示的示意级动作）、更多泳姿/错误类型
