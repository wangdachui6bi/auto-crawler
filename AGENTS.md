# AGENTS.md — crawler_studio

## 项目定义

crawler_studio 是一个 Electron 桌面应用，用途是：从需求文档（.docx/.xlsx）中解析出爬虫任务描述，结合平台登录后的真实接口探测，自动生成贴合 `frontend_monkey` 已有 `spiderFunc` 风格的 TypeScript 爬虫代码，并通过 diff 预览后写入目标仓库。

这不是一个通用爬虫框架，不是一个自由代码生成器。所有输出必须严格贴合 `frontend_monkey` 现有的模块结构和代码风格。

---

## 第一性原理

请使用第一性原理思考。你不能总是假设我非常清楚自己想要什么和该怎么得到。请保持审慎，从原始需求和问题出发。如果动机和目标不清晰，停下来和我讨论。

---

## 技术栈（不可替换）

| 层 | 技术 | 备注 |
|---|---|---|
| 桌面壳 | Electron 35 | main/preload/renderer 三进程 |
| 渲染器 | Vue 3 Composition API + Vite 6 | 单 App.vue + composables |
| 类型系统 | TypeScript 5, strict | main 侧用 NodeNext, renderer 侧用 Bundler |
| 浏览器自动化 | Playwright (chromium) | 仅在 scripts/login_jspec_dashboard.js 中使用 |
| 包管理 | yarn 1 | lockfile 已存在，不要切换 |
| 构建 | `yarn build:renderer` (vite) + `yarn build:electron` (tsc) | 无 webpack, 无 esbuild |

禁止引入新的运行时依赖，除非我明确要求。禁止引入 ESLint / Prettier 等工具链变更。

---

## 目录结构（固定，不可随意新增顶层目录）

```
src/
├── main/                       # Electron 主进程
│   ├── index.ts                # IPC 注册 + 窗口管理
│   └── services/
│       ├── documentParser.ts   # .docx/.xlsx 解析 → RequirementExtraction
│       ├── platformLogin.ts    # spawn 子进程运行 Playwright 脚本
│       ├── luminDirectory.ts   # Lumin SSO 账号目录查询
│       └── writePlan.ts        # diff 预览 + 写入 frontend_monkey
├── preload/
│   └── index.cts               # contextBridge 暴露 IPC API
├── renderer/
│   └── src/
│       ├── App.vue             # 唯一页面组件
│       ├── main.ts             # Vue 入口
│       ├── vite-env.d.ts       # window.crawlerStudio 类型声明
│       ├── components/
│       │   └── SectionCard.vue # 唯一 UI 子组件
│       ├── composables/
│       │   └── useGenerator.ts # 所有业务状态和操作
│       └── styles/
│           └── global.css      # 全局样式
├── generator/
│   ├── index.ts                # generateCrawlerDraft 入口
│   ├── platforms/
│   │   └── profiles.ts         # PlatformProfile 静态配置
│   └── templates/
│       └── spiderTemplate.ts   # 所有模板构建函数
├── shared/
│   ├── types.ts                # 全量类型定义（唯一类型来源）
│   └── platformWorkspace.ts    # 平台 URL/MarketId 默认值
scripts/
├── dev-electron.mjs            # 开发启动编排
└── login_jspec_dashboard.js    # Playwright 登录 + 接口探测脚本
```

---

## 核心数据流（不可打破）

```
需求文档 (.docx/.xlsx)
    ↓ documentParser.ts
RequirementExtraction (含 tasks[])
    ↓ UI 选择 task → 填充 GenerationInput
    ↓ 可选: Playwright 探测 → 补充 requestUrl / responseFieldHints
    ↓ generator/index.ts
GenerationResult (含 artifacts[], registration)
    ↓ writePlan.ts
FileDiff[] → 预览 → 写入 frontend_monkey
```

任何修改都必须维护这条链路的完整性。不允许跳过中间步骤，不允许绕过类型约束。

---

## IPC 通道（固定契约）

| 通道 | 方向 | 参数 → 返回 |
|---|---|---|
| `app:get-context` | renderer → main | `void` → `AppContext` |
| `dialog:pick-requirement` | renderer → main | `void` → `string \| null` |
| `requirement:import` | renderer → main | `string` → `ImportResult` |
| `generator:run` | renderer → main | `GenerationInput` → `GenerationResult` |
| `write-plan:preview` | renderer → main | `GenerationInput` → `WritePlanPreview` |
| `write-plan:apply` | renderer → main | `GenerationInput` → `WritePlanApplyResult` |
| `platform:login` | renderer → main | `PlatformLoginInput` → `PlatformLoginResult` |
| `platform:analyze-generate` | renderer → main | `PlatformAnalyzeGenerateInput` → `PlatformAnalyzeGenerateResult` |
| `platform:cancel` | renderer → main | `void` → `boolean` |
| `platform:login-progress` | main → renderer | `PlatformLoginProgress` (event push) |

新增 IPC 通道时必须同步修改三个文件：`main/index.ts`、`preload/index.cts`、`vite-env.d.ts`。

---

## 类型系统规则

- 所有跨进程共享类型定义在 `src/shared/types.ts`，这是唯一的类型来源
- 不允许在 renderer / main / generator 中重复定义等价类型
- 不允许使用 `any` 替代已有的具体类型
- 新增类型必须放在 `src/shared/types.ts` 中
- 当前支持的平台: `PlatformId = 'PHDJS' | 'PHBSD' | 'PHZJX'`
- 当前支持的模板: `TemplateKind = 'csv' | 'file'`
- 当前支持的预设: `GeneratorPresetId = 'generic' | 'phzjx_monthly_...' | 'phzjx_daily_...' | 'phzjx_daily_...24_period_...'`

---

## 代码模板生成规则

`spiderTemplate.ts` 中的模板按以下分支选择，不可自行发明新分支：

| 条件 | 模板路径 |
|---|---|
| `generatorPreset` 以 `phzjx_` 开头且匹配 `phzjxSettlementPresets` | 生成具体预设 spider + `spotSimulatedSettlementShared.ts` |
| `templateKind === 'file'` | InfoNode + fileCrawlerFunc 风格 |
| `profile.id === 'PHBSD'` | sdGmRequest + X-Web-Path + FIELD_MAPPING |
| `profile.id === 'PHZJX'` (非预设) | request + currentRoute header |
| 默认 (PHDJS) | InfoNode.getMenuGuid + queryMenuData CSV 风格 |

不允许在这些分支之外创建新的模板风格，除非我明确要求。

---

## Playwright 脚本规则（scripts/login_jspec_dashboard.js）

- 这是一个独立的 Node.js 脚本，由 `platformLogin.ts` 通过 `spawn` 运行
- 通过 `[progress] step|message` 格式向父进程汇报进度
- 通过 `[json]{...}` 单行输出最终结果
- 脚本完成后必须 `process.exit(0)` 确保进程退出
- 所有 `response.text()` 调用必须有超时保护
- 不使用 `waitForLoadState('networkidle')`，使用 `waitForNetworkSettle` 替代
- 不允许在脚本中硬编码业务逻辑，保持通用的菜单导航 + 接口捕获 + 评分模式

---

## 方案规范

当需要给出修改或重构方案时必须符合以下规范：

- **不允许给出兼容性或补丁性的方案**：找到根因，直接修正
- **不允许过度设计**：保持最短路径实现，且不能违反上述架构约束
- **不允许自行给出需求以外的方案**：例如兜底和降级方案，这可能导致业务逻辑偏移
- **必须保方案的逻辑正确**：必须经过全链路的逻辑验证，从类型定义 → IPC → 主进程 → 渲染器全部对齐
- **不允许引入新文件**：除非功能确实不属于任何现有模块

---

## 修改代码的硬性要求

1. 修改前必须先读取目标文件，理解上下文
2. 修改 `src/shared/types.ts` 后，检查所有引用该类型的文件是否需要同步更新
3. 修改 IPC 通道时，必须同步 `main/index.ts` + `preload/index.cts` + `vite-env.d.ts`
4. 修改 `useGenerator.ts` 暴露的新函数时，必须同步 `App.vue` 的解构和模板
5. 修改主进程代码后必须 `yarn build:electron` 重新编译，渲染器代码由 Vite HMR 自动生效
6. 不允许修改 `tsconfig.*.json` 的 paths / include / compilerOptions 除非我明确要求
7. 不允许修改 `package.json` 的 scripts 定义除非我明确要求

---

## 构建与验证

```bash
yarn build:electron          # 编译主进程 + preload → dist-electron/
yarn build:renderer          # 编译渲染器 → dist/renderer/
yarn typecheck               # 全量类型检查（renderer + node）
yarn dev                     # 仅启动 Vite 渲染器 dev server
yarn dev:electron            # 启动完整开发环境（Vite + tsc watch + Electron）
```

修改主进程/preload 代码后，`dev:electron` 的 tsc watch 会自动重编译并重启 Electron。如果手动测试，先 `yarn build:electron`。

---

## 禁止事项清单

- 禁止引入新的 npm 依赖（除非我明确要求）
- 禁止创建新的顶层目录
- 禁止修改 Electron 的 contextIsolation / nodeIntegration 安全配置
- 禁止在渲染器进程中直接使用 Node.js API
- 禁止在 `login_jspec_dashboard.js` 中引入除 `playwright` 和 `node:*` 之外的依赖
- 禁止将密码、token 等凭据硬编码到提交的代码中（调试用途的硬编码需在提交前移除）
- 禁止使用 `// @ts-ignore` 或 `as any` 绕过类型检查
- 禁止在代码注释中解释改动意图（那是 commit message 的职责）
- 禁止生成 README.md 或其他文档文件（除非我明确要求）

---

## 信息不足时的行为

如果我的需求描述不完整，或者你无法确定：
- 修改应该放在哪个文件
- 某个类型应该怎么定义
- 模板分支应该选哪个
- 接口字段应该怎么映射

**停下来问我**，不要猜测，不要给出"可能的方案"让我选。给出你需要知道的具体信息，我来回答。
