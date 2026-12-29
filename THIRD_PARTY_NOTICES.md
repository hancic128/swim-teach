# 第三方资源与许可

本项目使用了以下第三方资源，按原许可要求保留署名与许可声明。

## TalktoFit 3D Exercises —— 人体模型、肌肉纹理

- 来源：https://github.com/cihataykas/talktofit-3d-exercises
- 用到的文件：`data/rigs/body-palm-male.{json,bin}`、`data/skins/male.jpg`
- 许可：MIT License，Copyright (c) 2026 Mustafa Cihat Aykaş
- 用途：经 `scripts/ttf-to-glb.mjs` 转换为标准 GLB（`public/models/anatomy-male.glb`），作为解剖人体模型
- 原许可见下方。

## three.js 示例模型（Soldier.glb）—— 仅作对照/回退 Profile

- 来源：https://threejs.org/examples/（`models/gltf/Soldier.glb`）
- 许可：three.js 仓库为 MIT；模型原出处为 Mixamo（需遵守 Adobe 的 Mixamo 使用条款）
- 用途：仅作 `mixamo-soldier` RigProfile 的对照资产，**正式使用前应替换为 CC0 模型**

---

## MIT License (TalktoFit 3D Exercises)

```
MIT License

Copyright (c) 2026 Mustafa Cihat Aykaş

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
