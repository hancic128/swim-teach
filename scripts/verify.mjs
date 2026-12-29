/**
 * 无头验证：用 CDP 直接驱动本机 Chrome，验证 3D 管线是否真的跑通了。
 *
 * 不依赖 puppeteer —— Node 24 自带全局 WebSocket，手写一个最小 CDP 客户端即可，
 * 少一个依赖、少一层版本漂移。
 *
 * 检查项：
 *   1. 页面能加载、模型能解析、无 JS 报错
 *   2. 姿势引擎确实在驱动骨骼：同一关节在不同阶段的���界坐标必须不同
 *   3. 时间轴可以被外部驱动（setTime）→ 说明内容与渲染解耦
 *   4. 渲染循环在跑（fps > 0）
 *   5. 截图存档，人工肉眼复核
 *
 * 注意：无头环境走 SwiftShader 软件渲染，fps 只能当相对参考，不能代表真实 GPU 性能。
 */
import { spawn, execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

/** 本机 Chrome 路径：优先 CHROME_PATH，其次 puppeteer 缓存目录，最后从 PATH 找 */
function findChrome() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const cache = '/root/.cache/puppeteer/chrome';
  if (fs.existsSync(cache)) {
    for (const ver of fs.readdirSync(cache)) {
      for (const sub of ['chrome-linux64/chrome', 'chrome-linux/chrome']) {
        const p = path.join(cache, ver, sub);
        if (fs.existsSync(p)) return p;
      }
    }
  }
  for (const name of ['chromium', 'chromium-browser', 'google-chrome', 'google-chrome-stable', 'chrome']) {
    try {
      return execSync(`command -v ${name}`, { encoding: 'utf8' }).trim();
    } catch { /* 继续找 */ }
  }
  console.error('找不到 Chrome，请用 CHROME_PATH 指定路径');
  process.exit(1);
}
const CHROME = findChrome();
const PORT = 9333;
const URL_ = process.argv[2] ?? 'http://127.0.0.1:4173/';
const OUT = path.resolve('.verify');
fs.mkdirSync(OUT, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- 最小 CDP 客户端 ----------
class CDP {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.pending = new Map();
    this.events = [];
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        msg.error ? reject(new Error(JSON.stringify(msg.error))) : resolve(msg.result);
      } else if (msg.method) {
        this.events.push(msg);
      }
    });
  }
  send(method, params = {}) {
    const id = ++this.id;
    this.ws.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      setTimeout(() => {
        if (this.pending.has(id)) {
          this.pending.delete(id);
          reject(new Error(`CDP timeout: ${method}`));
        }
      }, 30000);
    });
  }
  async eval(expression) {
    const r = await this.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
    });
    if (r.exceptionDetails) throw new Error(`页面异常: ${r.exceptionDetails.text} ${JSON.stringify(r.exceptionDetails.exception?.description ?? '')}`);
    return r.result?.value;
  }
}

async function connect() {
  for (let i = 0; i < 60; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}/json/list`);
      const targets = await res.json();
      const page = targets.find((t) => t.type === 'page');
      if (page) {
        const ws = new WebSocket(page.webSocketDebuggerUrl);
        await new Promise((resolve, reject) => {
          ws.addEventListener('open', resolve, { once: true });
          ws.addEventListener('error', reject, { once: true });
        });
        return new CDP(ws);
      }
    } catch { /* 还没起来 */ }
    await sleep(250);
  }
  throw new Error('无法连接到 Chrome DevTools');
}

// ---------- 主流程 ----------
const chrome = spawn(CHROME, [
  '--headless=new',
  `--remote-debugging-port=${PORT}`,
  '--no-sandbox',
  '--disable-dev-shm-usage',
  '--disable-gpu-sandbox',
  '--use-gl=angle',
  '--use-angle=swiftshader',
  '--enable-unsafe-swiftshader',
  '--hide-scrollbars',
  '--window-size=1440,900',
  'about:blank',
], { stdio: 'ignore' });

let cdp;
const failures = [];
const check = (name, ok, detail = '') => {
  console.log(`${ok ? '  ✅' : '  ❌'} ${name}${detail ? ' — ' + detail : ''}`);
  if (!ok) failures.push(`${name}${detail ? ': ' + detail : ''}`);
};

try {
  cdp = await connect();
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Log.enable');

  // 抓取页面 console 输出（rig 层会用 console.warn 报告缺失骨骼）
  const consoleLines = [];
  const origPush = cdp.events.push.bind(cdp.events);
  cdp.events.push = (ev) => {
    if (ev.method === 'Runtime.consoleAPICalled') {
      const text = (ev.params.args ?? [])
        .map((a) => a.value ?? a.description ?? a.type)
        .join(' ');
      consoleLines.push(`[${ev.params.type}] ${text}`);
    }
    if (ev.method === 'Log.entryAdded') {
      consoleLines.push(`[log:${ev.params.entry.level}] ${ev.params.entry.text}`);
    }
    return origPush(ev);
  };

  console.log(`\n▶ 打开 ${URL_}`);
  await cdp.send('Page.navigate', { url: URL_ });

  // 等待应用就绪
  let ready = false;
  for (let i = 0; i < 80; i++) {
    await sleep(250);
    ready = await cdp.eval('!!(window.__poc && window.__poc.ready)').catch(() => false);
    if (ready) break;
  }
  check('应用就绪（模型加载 + 渲染循环启动）', ready);
  if (!ready) {
    const errs = await cdp.eval('JSON.stringify((window.__poc && window.__poc.errors) || [])').catch(() => '?');
    console.log('  页面错误:', errs);
  }

  await sleep(1500);

  const fps = await cdp.eval('window.__poc.fps');
  check('渲染循环在跑', fps > 0, `fps=${fps}（软件渲染，仅作参考）`);

  const errors = await cdp.eval('JSON.stringify((window.__poc && window.__poc.errors) || [])');
  check('无 JS 运行时错误', errors === '[]', errors);

  if (consoleLines.length) {
    console.log('  ── 页面 console ──');
    consoleLines.slice(0, 12).forEach((l) => console.log('   ', l.slice(0, 220)));
  }

  // --- 姿势引擎验证：不同阶段，同一关节的世界坐标必须不同 ---
  const sample = async (t) => {
    await cdp.eval(`window.__poc.setTime(${t})`);
    await sleep(700);
    return await cdp.eval('JSON.stringify(window.__poc.joints)');
  };

  const j0 = JSON.parse(await sample(0.3) || '{}');   // 前伸
  const j1 = JSON.parse(await sample(1.4) || '{}');   // 抓水
  const j2 = JSON.parse(await sample(2.7) || '{}');   // 推水

  if (!j0.handL || !j2.handL) {
    check('关节探针可用', false, '未拿到骨骼世界坐标');
  } else {
    const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    const handMove = dist(j0.handL, j2.handL);
    const elbowMove = dist(j0.lowerArmL, j2.lowerArmL);
    check('划手循环在驱动左手（抓水↔推水 位移显著）', handMove > 0.25, `handL 位移=${handMove.toFixed(3)}m`);
    check('肘部随之运动', elbowMove > 0.1, `lowerArmL 位移=${elbowMove.toFixed(3)}m`);
    console.log('    前伸 handL =', j0.handL, ' 抓水 =', j1.handL, ' 推水 =', j2.handL);

    const headStable = dist(j0.head, j1.head) < 0.25;
    check('头部基本稳定（未被手臂动作带飞）', headStable, `位移=${dist(j0.head, j1.head).toFixed(3)}m`);

    // 参数滑块：改参数后同一时刻的姿势必须变化
    await cdp.eval('window.__poc.setTime(0.3)');
    await sleep(500);
    const before = JSON.parse(await cdp.eval('JSON.stringify(window.__poc.joints)'));
    await cdp.eval("window.__poc.setParam('armAmplitude', 1.4)");
    await sleep(500);
    const after = JSON.parse(await cdp.eval('JSON.stringify(window.__poc.joints)'));
    const paramMove = dist(before.handL, after.handL);
    check('参数滑块实时改变动作（划手幅度 1.0→1.4）', paramMove > 0.05, `handL 位移=${paramMove.toFixed(3)}m`);
    await cdp.eval("window.__poc.setParam('armAmplitude', 1.0)");
  }

  // --- 截图存档 ---
  const shoot = async (name, t, view) => {
    if (view) await cdp.eval(`window.__poc.setView(${JSON.stringify(view)})`);
    await cdp.eval(`window.__poc.setTime(${t})`);
    await sleep(700);
    const shot = await cdp.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(OUT, `${name}.png`), Buffer.from(shot.data, 'base64'));
    console.log('  📸', path.join(OUT, `${name}.png`));
  };

  const SIDE = [3.0, 1.25, 0];
  for (const [name, t] of [['1-reach', 0.3], ['2-catch', 1.4], ['3-pull', 2.7]]) {
    await shoot(name, t, null);
    await shoot(name.replace(/^(\d)-/, '$1s-side-'), t, SIDE);
  }

  await shoot('0-full', 0.3, [1.7, 1.45, 2.3]);

  // 骨架叠加截图
  await cdp.eval('window.__poc.setSkeleton(true)');
  await shoot('4-skeleton', 1.4, [1.7, 1.45, 2.3]);
  await cdp.eval('window.__poc.setSkeleton(false)');

  // 正误对照：并排两个模型
  await cdp.eval("window.__poc.setCompare(true)");
  await cdp.eval("window.__poc.setMistake('straight-arm')");
  await sleep(600);
  await shoot('5-compare', 1.4, [0, 1.45, 4.4]);
  await cdp.eval("window.__poc.setMistake('short-pull')");
  await shoot('5b-compare-short-pull', 2.7, [0, 1.45, 4.4]);
  await cdp.eval('window.__poc.setCompare(false)');
} catch (err) {
  console.error('验证脚本异常:', err);
  failures.push(String(err));
} finally {
  chrome.kill();
}

console.log(`\n${failures.length === 0 ? '✅ 全部通过' : '❌ 失败项:'}`);
failures.forEach((f) => console.log('   -', f));
process.exit(failures.length === 0 ? 0 : 1);
