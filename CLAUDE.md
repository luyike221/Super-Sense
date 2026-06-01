# CLAUDE.md

面向在本仓库中工作的 Claude Code 的指南。Super Productivity 是基于 Angular + Electron + Capacitor 的待办与时间追踪应用。

## 按任务类型必读文档

- 样式相关改动 → [`docs/styling-guide.md`](docs/styling-guide.md)
- 面向用户的功能改动 → [`docs/documentation-guide.md`](docs/documentation-guide.md)
- 同步、操作日志（op-log）、向量时钟 → [`docs/sync-and-op-log/`](docs/sync-and-op-log/)
- 涉及已同步状态的 effects / reducers / 批量 dispatch → [`docs/sync-and-op-log/contributor-sync-model.md`](docs/sync-and-op-log/contributor-sync-model.md)
- E2E 测试 → [`e2e/CLAUDE.md`](e2e/CLAUDE.md)
- 关键架构决策 → [`ARCHITECTURE-DECISIONS.md`](ARCHITECTURE-DECISIONS.md)

## 核心命令

**在汇报工作完成之前，对你修改过的每一个 `.ts` 或 `.scss` 文件都必须运行 `npm run checkFile <filepath>`。**

```bash
npm run checkFile <filepath>   # 单文件 prettier + lint
npm run prettier               # 多文件格式化
npm run lint                   # 多文件 lint
npm test                       # 全部单元测试（Jasmine/Karma，.spec.ts 与源码同目录）
npm run test:file <filepath>   # 单个 spec
npm run e2e                    # 全部 E2E（Playwright，较慢）
npm run e2e:file <path> -- --retries=0   # 单个 E2E（约 20s/条）；可用 --grep "name" 只跑一条
npm start                      # Electron 开发
ng serve                       # Web 开发（或 npm run startFrontend）
npm run dist                   # 生产构建（本地可构建各平台）
```

SuperSync E2E（docker-compose）及完整 E2E 说明见 [`e2e/CLAUDE.md`](e2e/CLAUDE.md)。

## 项目规则

### 语言与沟通（强制）

- **用户沟通：** 必须使用**简体中文**回答用户（说明、总结、提问、PR 描述等）。除非用户明确要求使用其他语言。
- **代码注释：** 新增或修改的注释（`//`、`/* */`、`<!-- -->` 等）必须使用**简体中文**。仅当注释是引用外部规范/协议原文、错误码、或第三方 API 固定英文表述时，可保留英文片段。
- **不适用本条：** 用户可见的 UI 文案仍只改 `en.json`（见下）；标识符、文件名、提交信息 `type(scope): description`、日志字段名等保持项目既有英文约定。

- **翻译：** UI 文案通过 `T` / `TranslateService` 管理。只编辑 `en.json`，不要改其他语言文件。
- **隐私：** 无分析、无追踪——除非用户主动同步，数据保留在本地。
- **Electron：** 使用 Electron 专用 API 前须检查 `IS_ELECTRON`。
- **模板：** 纯 HTML，尽量少用 CSS/class，谨慎使用 Angular Material。见 [`docs/styling-guide.md`](docs/styling-guide.md)。
- **严格 TypeScript：** 禁止 `any`（确实未知时用 `unknown`）。
- **状态：** 禁止直接修改 NgRx state——在 reducer 中返回新对象。优先使用 Signals 而非 Observables。
- **测试：** 为新的 service 与状态逻辑补充单元测试。

## 同步正确性规则

多数与状态相关的 PR 都会涉及。编辑前请阅读链接文档/源码以理解完整原因。规则 1–3 与 6 属于同一不变量——*一次用户意图 = 一条 op；重放/远程 op 不得再次触发 effects*——详见 [`docs/sync-and-op-log/contributor-sync-model.md`](docs/sync-and-op-log/contributor-sync-model.md)。

1. **Effects 注入 `LOCAL_ACTIONS`**，不得使用 `Actions`（`ALL_ACTIONS` 仅用于 op-log 捕获 effect；远程归档副作用走 `ArchiveOperationHandler`，而非 `ALL_ACTIONS`）。由 lint 强制（`no-actions-in-effects`）。→ [contributor-sync-model.md](docs/sync-and-op-log/contributor-sync-model.md)、`src/app/util/local-actions.token.ts`。
2. **优先基于 action 的 effects**；若使用基于 selector 的 effect，须加 `skipDuringSyncWindow()`。由 lint 强制（`require-hydration-guard`）。→ [contributor-sync-model.md](docs/sync-and-op-log/contributor-sync-model.md)。
3. **多实体变更 = meta-reducer**，不要用 effect 扇出（一次 reducer 遍历 = 一条 op）。→ [contributor-sync-model.md](docs/sync-and-op-log/contributor-sync-model.md)、`src/app/root-store/meta/task-shared-meta-reducers/`。
4. **逻辑日钟：** 「今天算哪一天？」须经由 `DateService`（`getLogicalTodayDate`、`isToday`、`todayStr`）。纯 reducer/selector 将 `startOfNextDayDiffMs` 作为参数传入，并调用 `isTodayWithOffset` 以保证重放确定性。原始字段 `DateService.startOfNextDayDiff` 为 `private`；在 service 边界使用 `getStartOfNextDayDiffMs()`。
5. **`TODAY_TAG`（`'TODAY'`）是虚拟标签**——切勿加入 `task.tagIds`；归属由 `task.dueWithTime` 或 `task.dueDay` 决定。`TODAY_TAG.taskIds` 仅用于排序。→ `ARCHITECTURE-DECISIONS.md` 决策 #2。
6. **批量 dispatch 循环：** 循环结束后执行 `await new Promise(r => setTimeout(r, 0))`（否则连续 50+ 次 dispatch 会丢状态）。→ [contributor-sync-model.md](docs/sync-and-op-log/contributor-sync-model.md)、`OperationApplierService.applyOperations()`。
7. **`SYNC_IMPORT` / `BACKUP_IMPORT`** 会替换状态，并有意丢弃并发 op（按向量时钟为 CONCURRENT 或 LESS_THAN）——这是设计行为，不是 bug。→ `SyncImportFilterService`。
8. **向量时钟：** `MAX_VECTOR_CLOCK_SIZE = 20`。服务端在冲突检测之后、入库之前修剪。→ `docs/sync-and-op-log/vector-clocks.md`。
9. **日志：** 使用 `Log.log({ id: task.id })`，禁止 `Log.log(task)` 或 `Log.log(title)`——日志历史可导出，不得记录用户内容。

## 提交信息

使用 Angular 格式：`type(scope): description`。类型：`feat`、`fix`、`docs`、`style`、`refactor`、`perf`、`test`、`build`、`ci`、`chore`。示例：`feat(tasks): add recurring task support`、`fix(sync): handle network timeout`。**禁止** `fix(test):` 或 `fix(e2e):`——测试相关改动使用 `test:`。

## 反模式

| 避免                               | 应改为                                   |
| ---------------------------------- | ---------------------------------------- |
| `any` 类型                         | 正确类型；确实未知时用 `unknown`         |
| 直接操作 DOM                       | Angular 绑定、`viewChild()`              |
| 在构造函数中产生副作用             | `async` pipe 或 `toSignal`               |
| 订阅后不做清理                     | `takeUntilDestroyed()` 或 async pipe     |
| 新代码使用 `NgModules`             | standalone components                    |
| 重复声明 Material 主题样式         | 使用现有主题变量                         |
| 用英文回复用户或写英文注释         | 简体中文沟通；新增/修改注释用中文        |
