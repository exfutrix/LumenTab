# LumenTab 目标与护栏（GOALS）

> 每项目标四件套：指标 + 实测基线 + 目标 + 护栏（不许变差的数），外加测量方法。无护栏的指标必被刷。
> 基线版本：`0971da81`（2026-12-31 普通人审计复测实测，沙盒 Chromium 软件渲染；真机 GPU 数字可能不同，同口径对比才有效）。

## 1. 普通人体验（产品目标）

| 指标 | 基线（0971da81） | 目标 | 护栏 | 测量方法 |
|---|---|---|---|---|
| 设置抽屉打开延迟（首开） | 0.98–1.35s，且无滑动帧整块瞬现 | ≤400ms 且有滑动中间帧 | 不得回退到 2.5s 级（0e413da6 为 2.5–4s） | 点击齿轮到抽屉到位计时 + 0/60/180/360ms rect 采样 |
| 设置抽屉打开延迟（二次/三次） | 3.09–3.20s / 3.76–3.88s，伴随 ~971ms longtask | ≤400ms | 二次打开不得慢于首开 | 同上，同一 profile 连开三次 |
| 纯白/极亮壁纸可读性 | 正文/链接/胶囊/Dock/提示对比度 16.87:1 ✅；齿轮图标仍白 ❌ | 全部可见元素 ≥4.5:1，含图标 path fill | 番茄全屏保持深底白字，不得被深墨逻辑误伤 | #FFFFFF 纯色 + 极亮壁纸，中英各测，截图+对比度计算 |
| 失败路径反馈覆盖 | URL 壁纸/非法引擎/天气设置路径有 Toast ✅；小坏文件、天气冷启动无 ❌ | 所有用户触发的失败都有 Toast 或占位文案，且原状态保留 | 已有 Toast 的路径不得退回静默 | 逐条构造失败（坏文件/坏链/离线/非法输入）截图验收 |
| 普通人十大旅程通过率 | 通过/基本通过 6（链接、Spotlight、四件套、设置浮层、分辨率、数据生命周期）；瑕疵 3（首装、语言×主题、原版核心） | 瑕疵清零，9/9 通过（旅程 10 为吐槽清单不计） | 已通过旅程不得回退 | 沿用普通人黑盒审计方法单 profile 串联复测 |

## 2. 正确性与数据安全（护栏优先）

| 指标 | 基线（0971da81） | 目标 | 护栏 | 测量方法 |
|---|---|---|---|---|
| pageerror / unhandledrejection | 0 / 0（报错清零达成；0e413da6 为 11 条） | 保持 0 | **任何一次 >0 即阻断合并** | 全程监听 pageerror/console.error/unhandledrejection/失败请求 |
| 语言切换数据完整性 | zh→en→ja→zh 链接/分组不丢、新增不消失 ✅（0e413da6 修复确认） | 保持 | 切语言不得改写链接/分组数据结构 | 单 profile 串联：存链接分组后切语言再新增，刷新核对 |
| 导出→重置→导入还原 | 链接/分组/折叠/笔记/声场/Frecency/语言/主题/引擎/CSS 还原 ✅；残留导出 JSON 内 about.version=22.4.0 | about.version 与 manifest 一致（1.0.0） | `chrome.storage.sync` 永不含 `lumentabAddons`；导出文件名 `lumentab-1.0.0 …json` | 真实点击导出/重置/导入逐项核对 + 只读查 sync |
| 核心回归 | 盲打 Spotlight 不丢首字、bz 排序第一、focus 1 以 1:00 开始、语言切换不丢数据，4/4 ✅ | 保持 4/4 并逐步扩充 | 任一回归失败阻断合并 | 每轮复测固定抽查，证据截图留档 |

## 3. 工程基线（红线即护栏）

| 指标 | 基线（0971da81） | 目标 | 护栏 | 测量方法 |
|---|---|---|---|---|
| `deno task types` | 通过，0.38s | 保持通过 | 不通过不合并 | 本地/CI 实跑记录耗时 |
| `deno task test` | **41 passed**，7.41s | 只增不减 | passed 数不得下降，failed 必须为 0 | 同上；删测试须说明理由 |
| `deno task build` | 通过，1.55s（chrome/firefox/edge/online） | 保持通过 | 四个目标全过 | 同上 |
| 默认权限面 | 三份 manifest 仅 `["storage"]`；bookmarks/topSites/search/tabs 在 optional；Alt+Q 注册 | 保持 | **默认权限不得新增**；无 host_permissions/content_scripts | 读三份 manifest + 构建产物核对 |
| 分包体积 | main.js 37.2KB、spotlight chunk 51.4KB、soundscape 28.7KB、oklch-guard 5.2KB、raindrop-fx 212.7KB 独立文件、共享 chunk 226.2KB（release/chrome 实测） | 首屏不增长 | raindrop-fx/ambient-audio 不得进 main.js 与 spotlight chunk；新增重型模块必须独立 chunk | 构建后查 release 产物大小与特征串 |
| 代码红线 | 无 eval/new Function（lint no-eval）；deno.json/lock 无新增依赖；仅 Deno 无 npm | 保持 | **无 eval、无新第三方依赖、不用 npm** | 全仓 grep + deno.json/lock diff |
| IME / reduced-motion 守卫 | 新增代码全守卫；上游残留已逐项修复中 | 新键盘处理 100% 带 IME 守卫；新动画守 prefers-reduced-motion | 新代码不得引入无守卫 keydown/动画 | 代码审查 + isComposing/keyCode=229 事件模拟 |

## 4. 已知尾巴（基线里带 ⚠️ 的，修完划掉）

1. 设置抽屉二次/三次打开 3 秒级瞬现（longtask 卡渲染）。
2. 纯白壁纸齿轮图标仍白。
3. 小坏文件上传无 Toast、破图入库。
4. 天气冷启动离线空白无占位。
5. 首装引导胶囊设置页加链接后不即时隐藏。
6. 快速添加开着点齿轮双重切换、设置打不开。
7. 导出 JSON 内 about.version=22.4.0 与 manifest 1.0.0 不一致。
8. URL 壁纸直连失败兜底仍有 bonjourr 代理分支，运行时依赖未完全切除；43/45 locale 扩展名仍为 Bonjourr（收尾验真 P1，待确认是否已修）。

> 更新规矩：每轮审计/复测后更新基线数字并注明版本与日期；目标达成后把目标改为护栏，不删行。
