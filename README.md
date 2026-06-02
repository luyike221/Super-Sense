# Super-Sense

**以 AI 助手为核心的待办与时间追踪应用**（基于 [Super Productivity](https://github.com/super-productivity/super-productivity)）。

用自然语言查询任务、分析完成情况、批量创建计划，并在你确认后再执行删除、归档或创建——数据默认留在本地，API 调用仅在你配置模型后发生。

---

## AI 助手能做什么

| 能力 | 说明 |
|------|------|
| **对话式管理** | 用中文描述意图，助手通过工具理解你的任务数据后回复 |
| **查询** | 过期/已完成/项目内/标题搜索等，先查再动 |
| **日总结** | 分析指定日（今天、昨天或 `YYYY-MM-DD`）的完成情况 |
| **创建** | 单任务或批量计划（如读书打卡、周计划），最多 50 条 |
| **删除 / 归档** | 提议范围后展示确认卡片，可勾选排除部分任务 |
| **安全边界** | 写操作一律 `propose_*` + 用户确认，LLM 不直接改库 |

典型说法示例：

- 「帮我看看昨天完成情况」
- 「删除所有已完成任务」
- 「帮我定个每天早上 9 点抢课的计划」

---

## 使用方式

1. 点击右下角 **✨** 打开右侧 **AI 助手** 侧边栏。
2. 在底部输入框发送消息（**Enter** 发送，**Shift+Enter** 换行）。
3. 出现待确认卡片时，核对预览后点击 **确认**；删除/归档类操作请用卡片按钮，不要只在输入框里回复「永久删除」（输入框可用于补充说明或触发确认卡片）。

### 配置模型

**设置 → Tasks → AI assistant**

- 启用 AI assistant
- **API Key**（支持 DeepSeek 等 OpenAI 兼容接口）
- **Base URL** / **Model**

也可在项目根目录 `.env` 中设置 `DEEPSEEK_API_KEY`，构建时会写入默认配置。

---

## 本地开发

```bash
npm install          # 首次
npm run startFrontend:log
```

浏览器打开 **http://localhost:4200/**。开发模式下保存即热更新，无需每次 `npm run dist`。

更完整的本地说明见 [`z-doc/01-启动项目.md`](z-doc/01-启动项目.md)。

### 架构要点（Task Agent）

```
用户 ↔ 右侧侧边栏 UI ↔ Orchestrator（LangChain + tool calling）
                              ↓
                    Tools（只读查询 / propose 写操作）
                              ↓
                    待确认卡片 → Executor → TaskService / NgRx
```

- 批量创建走 `addTasks`（单次 sync op）
- 批量删除走 `deleteTasks`
- 对话历史在工具调用往返间自动修补，避免 OpenAI 兼容 API 的 `tool_calls` 序列错误

独立脚本验证 LLM 连通性：[`demo/task-agent-deepseek/`](demo/task-agent-deepseek/)

---

## 其他

- 上游能力（时间追踪、同步、Issue 集成等）仍保留，详见 [官方 Wiki](https://github.com/super-productivity/super-productivity/wiki)。
- 参与贡献请参阅 [CONTRIBUTING.md](CONTRIBUTING.md)。

---

## :scroll: License

This project is licensed under the **MIT License**. See the [LICENSE](LICENSE) file for the full text.

**Copyright (c) 2018 Johannes Millan**

You are free to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of this software, provided that the above copyright notice and this permission notice are included in all copies or substantial portions of the software.

The software is provided **"AS IS"**, without warranty of any kind. See [LICENSE](LICENSE) for details.
