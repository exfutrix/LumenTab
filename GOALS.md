# LumenTab 目标与护栏（GOALS）

> 每项目标四件套：指标 + 实测基线 + 目标 + 护栏（不许变差的数），外加测量方法。无护栏的指标必被刷。
> 基线版本：`Batch 4`（2027-01-02，本地零 `bonjourr.fr` 运行时依赖；A/B 类死选项与冗余图标底框已清理；设城市地理编码去重；图标全失败 24h 本地缓存上限 300；新增 6 套动态流光极光预设；离线 4 张真实极简风景摄影 623.6KB；联网增强开启后为 46 张早中晚夜精选 Wikimedia Commons 风景摄影；历史 `0971da81` / `7d16bbb8` 数字保留对照）。

## 1. 普通人体验（产品目标）

| 指标 | 基线（7d16bbb8 + 方案 1；括号为 0971da81 历史） | 目标 | 护栏 | 测量方法 |
|---|---|---|---|---|
| 设置抽屉打开延迟（首开） | 1× `273ms` / 4×+a11y `285ms`，`distinctX` 15/13，无 >200ms longtask（0971da81: 0.98–1.35s 瞬现） | ≤400ms 且有滑动中间帧 | 不得回退到 2.5s 级（0e413da6 为 2.5–4s） | 扩展模式点击齿轮到抽屉到位计时 + 16ms rect 采样 |
| 设置抽屉打开延迟（全入口） | 1× 二开 `247ms` / 三开 `272ms` / resize `244ms` / Spotlight `243ms` / 右键 `243ms`（`distinctX` 14–15）；4×+a11y 二开 `304ms` / 三开 `297ms` / resize `328ms` / Spotlight `301ms` / 右键 `360ms`（`distinctX` 10–14），均无 >200ms longtask（0971da81: 二/三开 3.09–3.88s；7d16bbb8 Linux 沙盒复测: 1.84–4.50s） | 全部 ≤400ms 且无 >200ms longtask | 二次打开不得慢于首开 +100ms，全入口不得出现 >200ms longtask | 同一 profile 串联测首开/二开/三开/resize后/Spotlight/右键 |
| 纯白/极亮壁纸可读性 | 全部可见元素（含齿轮 path fill、天气云图标、模拟时钟表盘/指针、分组胶囊、Dock、链接、问候、日期）`16.87:1` ✅（7d16bbb8 复测确认；0971da81: 齿轮仍白 ❌） | 全部可见元素 ≥4.5:1，含图标 path fill | 番茄全屏保持深底白字，不得被深墨逻辑误伤 | #FFFFFF 纯色 + 极亮壁纸，中英各测，截图+对比度计算 |
| 失败路径反馈覆盖 | URL 壁纸/非法引擎/天气设置路径及冷启动离线/小坏文件/坏图标/非法 JSON 均已 Toast 或占位 ✅（7d16bbb8 复测确认；0971da81: 小坏文件、天气冷启动无 ❌） | 所有用户触发的失败都有 Toast 或占位文案，且原状态保留 | 已有 Toast 的路径不得退回静默 | 逐条构造失败（坏文件/坏链/离线/非法输入）截图验收 |
| 普通人十大旅程通过率 | 通过/基本通过 6（链接、Spotlight、四件套、设置浮层、分辨率、数据生命周期）；瑕疵 3（首装、语言×主题、原版核心） | 瑕疵清零，9/9 通过（旅程 10 为吐槽清单不计） | 已通过旅程不得回退 | 沿用普通人黑盒审计方法单 profile 串联复测 |

## 2. 正确性与数据安全（护栏优先）

| 指标 | 基线（7d16bbb8 + 方案 1） | 目标 | 护栏 | 测量方法 |
|---|---|---|---|---|
| pageerror / unhandledrejection | 0 / 0（报错清零保持；0e413da6 为 11 条） | 保持 0 | **任何一次 >0 即阻断合并** | 全程监听 pageerror/console.error/unhandledrejection/失败请求 |
| 语言切换数据完整性 | zh→en→ja→zh 链接/分组不丢、新增不消失 ✅（0e413da6 修复，7d16bbb8 保持） | 保持 | 切语言不得改写链接/分组数据结构 | 单 profile 串联：存链接分组后切语言再新增，刷新核对 |
| 导出→重置→导入还原 | 链接/分组/笔记/自定义 CSS/语言/lateevening 完整还原，导出 JSON 内 `about.version=1.0.0` ✅（同步内部 schema 保持 `22.4.0` 且 `lumentabAddons` 不入 sync） | about.version 与 manifest 一致（1.0.0） | `chrome.storage.sync` 永不含 `lumentabAddons`；导出文件名 `lumentab-1.0.0 …json` | 真实点击导出/重置/导入逐项核对 + 只读查 sync |
| 核心回归 | 盲打 Spotlight 不丢首字、bz 排序第一、focus 1 以 1:00 开始、语言切换不丢数据，4/4 ✅ | 保持 4/4 并逐步扩充 | 任一回归失败阻断合并 | 每轮复测固定抽查，证据截图留档 |

## 3. 工程基线（红线即护栏）

| 指标 | 基线（方案 1 实测） | 目标 | 护栏 | 测量方法 |
|---|---|---|---|---|
| `deno task types` | 通过，`1.10s–2.03s` | 保持通过 | 不通过不合并 | 本地/CI 实跑记录耗时 |
| `deno task test` | **85 passed** (23 steps), 0 failed，`~7s`（0971da81: 41；7d16bbb8: 47；方案1: 49；Wave 1: 62；Wave 2: 64；Wave 3: 66；Wave 4: 67；Batch 1: 74；Batch 2: 77；Batch 3: 78；Batch 4: 85） | 只增不减 | passed 数不得下降，failed 必须为 0 | 同上；删测试须说明理由 |
| `deno task build` | 通过，`0.64s–1.43s`（chrome/firefox/edge/online 四目标全过） | 保持通过 | 四个目标全过 | 同上 |
| 默认权限面 | 三份 manifest 仅 `["storage"]`；bookmarks/topSites/search/tabs 在 optional；Alt+Q 注册；Firefox 额外声明 `data_collection_permissions: { required: ["none"], optional: ["locationInfo", "authenticationInfo", "websiteActivity"] }` 并配运行时授权门控 | 保持 | **默认权限不得新增**；无 host_permissions/content_scripts；新增外发类别必须同步 AMO 声明与门控 | 读三份 manifest + 构建产物核对 |
| 分包体积 | main.js 187.5KB、共享 chunk 126.5KB、spotlight chunk 43.3KB、soundscape 31.6KB、raindrop-fx 212.7KB 独立文件（release/chrome 实测；内置 30 个品牌图标 + 4 张本地 Daylight 壁纸） | 首屏不增长 | raindrop-fx/ambient-audio 不得进 main.js 与 spotlight chunk；新增重型模块必须独立 chunk | 构建后查 release 产物大小与特征串 |
| 代码红线 | 无 eval/new Function（lint no-eval）；deno.json/lock 无新增依赖；仅 Deno 无 npm | 保持 | **无 eval、无新第三方依赖、不用 npm** | 全仓 grep + deno.json/lock diff |
| IME / reduced-motion 守卫 | 新增代码全守卫（含 QuickAdd 全局 capture `Escape` 守卫 `isComposing \|\| keyCode === 229`）；上游残留已逐项修复中 | 新键盘处理 100% 带 IME 守卫；新动画守 prefers-reduced-motion | 新代码不得引入无守卫 keydown/动画 | 代码审查 + isComposing/keyCode=229 事件模拟 |

## 4. 已知尾巴（基线里带 ⚠️ 的，修完划掉）

1. ~~设置抽屉二次/三次打开 3 秒级瞬现（longtask 卡渲染）。~~（已闭环：方案 1 加 `body.potato` 全外挂零模糊 + 时区 1,669 `<option>` 懒填充，抽屉节点 2,934→1,080，6 入口实测 243–360ms，无 >200ms longtask；待 Linux 沙盒独立复测确认。）
2. ~~纯白壁纸齿轮图标仍白。~~（已闭环：`7d16bbb8` 复测确认齿轮/天气/模拟时钟/胶囊/Dock 全 `16.87:1`。）
3. ~~小坏文件上传无 Toast、破图入库。~~（已闭环：`7d16bbb8` 复测确认坏图/坏视频/不支持格式/坏图标/非法 JSON 均 Toast 且保留原状态。）
4. ~~天气冷启动离线空白无占位。~~（已闭环：`7d16bbb8` 复测确认首装与刷新后显示「天气暂不可用」占位。）
5. ~~首装引导胶囊设置页加链接后不即时隐藏。~~（已闭环：`7d16bbb8` 复测确认回首页即时隐藏。）
6. ~~快速添加开着点齿轮双重切换、设置打不开；任意焦点按 Esc 误触发 `toggle-settings`。~~（已闭环：`7d16bbb8` 修复双重切换，方案 1 补全局 capture `Escape` + IME 守卫，任意焦点 Esc 只关 QuickAdd，紧跟首击齿轮正常打开。）
7. ~~导出 JSON 内 about.version=22.4.0 与 manifest 1.0.0 不一致。~~（已闭环：方案 1 导出输出 `about.version=1.0.0`，兼容层识别 LumenTab `1.x` 免跑旧迁移，旧 Bonjourr 迁移测试与 1.0.0 往返还原全过。）
8. ~~URL 壁纸直连失败兜底仍有 bonjourr 代理分支、链接 favicon 仍走 `services.bonjourr.fr`，运行时依赖未完全切除；43/45 locale 扩展名仍为 Bonjourr（单独排期）。~~（已闭环：Wave 3 切除全部 `bonjourr.fr` 运行时请求；Batch 1 补全旧数据 `newLinkIcons` 逃逸修复、Firefox AMO 可选 `data_collection_permissions` 门控、天气设城市即刻渲染与切语言零请求、URL 壁纸失败保留原图、删除死搜索栏；Batch 2 新增默认关闭的「联网增强」总开关，支持 73 张精选 Picsum 风景壁纸与 DuckDuckGo 图标本地缓存；Batch 3 修复切回内置壁纸时残留摄影师署名。）
9. （观察项）书签导入弹窗在 headless 下授权挂起，需真机点击确认一次。~~联网增强关闭时无内置图标的站点在直连 `/favicon.ico` 超时前短暂为空白圆角框，结算后回落首字母 SVG。~~（已闭环：2d707e21 离屏探测消除闪烁 + Batch 4 扩展 24h 全失败缓存后二次打开零请求秒出首字母 SVG。）

> 更新规矩：每轮审计/复测后更新基线数字并注明版本与日期；目标达成后把目标改为护栏，不删行。
