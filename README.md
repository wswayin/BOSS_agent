# BOSS Agent

<p>
  <a href="#zh">中文</a> |
  <a href="#en">English</a>
</p>

---

## <a id="zh"></a>中文

BOSS Agent 是一个 Windows 桌面端多员工 AI 工作台。你是 Boss，可以把目标交给 CEO，由 CEO 拆成阶段计划，再协调产品经理、开发、QA & 交付、HR 等员工推进。

### 目录

- [适合做什么](#zh-use-cases)
- [开始使用](#zh-get-started)
- [界面导览](#zh-ui)
- [模型服务](#zh-provider)
- [员工与审批](#zh-employees)
- [隐私与安全](#zh-security)
- [常见问题](#zh-faq)
- [English](#en)

### <a id="zh-use-cases"></a>适合做什么

- 把一个较大的目标拆成可执行的阶段计划。
- 让不同职责的员工分别处理产品、实现、质量检查和交付。
- 在同一个桌面工作台里查看任务历史、审批项、交付物和员工配置。
- 为不同员工配置不同模型服务和模型名称。

### <a id="zh-get-started"></a>开始使用

1. 打开 BOSS Agent。
2. 在首页输入你想完成的目标。
3. 先到“插件库”配置可用的模型服务。
4. 回到“新项目”，提交任务。
5. 在需要审批时，从“日程”或任务界面处理审批。

如果你打开后仍看到旧界面，请确认启动的是最新安装的 BOSS Agent，而不是旧目录里的历史版本。

### <a id="zh-ui"></a>界面导览

- **新项目**：默认首页，保持简洁，只放一个新会话输入窗口。
- **员工图**：查看组织结构和员工信息；员工模型配置、创建员工等设置按需展开。
- **插件库**：配置模型服务和当前会话的实时执行开关。
- **日程**：查看任务历史、审批和交付状态。
- **历史对话**：只显示真实任务记录；没有真实任务时会显示空状态。
- **设置**：查看常规状态、员工与模型、模型服务与插件；详细配置不会默认展开。

### <a id="zh-provider"></a>模型服务

BOSS Agent 需要可用的模型服务才能真正执行任务。没有模型、凭据不可用或服务请求失败时，界面会直接提示错误。

当前支持：

- OpenAI-compatible 模型服务。
- Claude Messages 模型服务。
- 自定义 OpenAI-compatible 网关地址。
- 通过环境变量或 Windows Credential Manager 引用读取凭据。

BOSS Agent 不会在设置界面要求你直接输入原始 API Key。请使用受控的凭据引用方式，并避免把密钥写入聊天或文档。

### <a id="zh-employees"></a>员工与审批

- Boss 是你本人，不会出现在员工列表里。
- CEO 负责先理解目标并创建阶段计划。
- 产品经理、开发、QA & 交付、HR 会根据计划承担不同工作。
- Boss 可以直接创建员工。
- HR 创建的是草稿提案，需要 Boss 批准后才会成为可用员工。
- 高风险操作会进入审批流程，不会静默执行。

### <a id="zh-security"></a>隐私与安全

- 不要把真实 API Key 写进聊天、截图或共享文档。
- Provider 凭据应通过环境变量或 Windows Credential Manager 引用。
- 高风险命令需要 Boss 审批。
- 当前审批通过的命令请求只会被记录，不会直接执行外部系统命令。
- 如果使用未签名安装包，Windows 可能显示未知发布者提示，请只安装来自可信来源的版本。

### <a id="zh-faq"></a>常见问题

**为什么提交任务后提示模型不可用？**

请先在“插件库”里启用模型服务，并确认凭据可以被系统读取。

**为什么首页历史对话是空的？**

历史对话只显示真实任务记录。还没有执行过任务时会显示空状态。

**设置里为什么没有一开始展开所有表单？**

设置采用渐进式展开，先显示必要状态，需要编辑时再打开对应设置项。

**Boss 为什么不在员工图里？**

Boss 是用户和审批方，不是被调度的员工。

---

## <a id="en"></a>English

BOSS Agent is a Windows desktop AI workbench with multiple specialist employees. You are the Boss. You can give a goal to the CEO, and the CEO turns it into staged work for Product Manager, Developer, QA & Delivery, HR, and other employees.

### Contents

- [What It Is For](#en-use-cases)
- [Getting Started](#en-get-started)
- [Interface Guide](#en-ui)
- [Model Providers](#en-provider)
- [Employees And Approvals](#en-employees)
- [Privacy And Safety](#en-security)
- [FAQ](#en-faq)
- [中文](#zh)

### <a id="en-use-cases"></a>What It Is For

- Break a large goal into executable stages.
- Let specialist employees handle product, implementation, quality, and delivery work.
- Review task history, approvals, artifacts, and employee settings in one desktop workspace.
- Assign different model providers and model names to different employees.

### <a id="en-get-started"></a>Getting Started

1. Open BOSS Agent.
2. Enter the goal you want to complete on the home screen.
3. Configure a runnable model provider from “Plugin library”.
4. Return to “New project” and submit the task.
5. Handle approvals from “Schedule” or the task view when needed.

If the old interface still appears, make sure you are launching the latest installed BOSS Agent instead of an older copy from another folder.

### <a id="en-ui"></a>Interface Guide

- **New project**: the default home screen, kept simple with a single new-session input.
- **Employee graph**: organization and employee information; employee model editing and creation controls expand only when needed.
- **Plugin library**: model provider configuration and current-session live execution controls.
- **Schedule**: task history, approvals, and delivery state.
- **Conversation history**: real task records only; it shows an empty state when no task has run yet.
- **Settings**: general state, employees/models, and providers/plugins; detailed forms stay collapsed by default.

### <a id="en-provider"></a>Model Providers

BOSS Agent needs a runnable model provider to execute tasks. If no model is configured, credentials are unavailable, or a provider request fails, the interface reports the problem directly.

Supported provider paths:

- OpenAI-compatible model providers.
- Claude Messages model providers.
- Custom OpenAI-compatible gateway URLs.
- Credentials read through environment variables or Windows Credential Manager references.

BOSS Agent does not ask you to paste raw API keys into the settings UI. Use controlled credential references, and avoid placing secrets in chats or documents.

### <a id="en-employees"></a>Employees And Approvals

- Boss is you, so Boss is not listed as an employee.
- CEO understands the goal first and creates the staged plan.
- Product Manager, Developer, QA & Delivery, and HR take different responsibilities.
- Boss can create active employees directly.
- HR creates draft proposals that require Boss approval before becoming active employees.
- High-risk actions go through approval and are not executed silently.

### <a id="en-security"></a>Privacy And Safety

- Do not put real API keys in chats, screenshots, or shared documents.
- Provider credentials should be referenced through environment variables or Windows Credential Manager.
- High-risk commands require Boss approval.
- Approved command requests are currently recorded only; they do not directly execute external system commands.
- If you use an unsigned installer, Windows may show an unknown-publisher warning. Install only versions from trusted sources.

### <a id="en-faq"></a>FAQ

**Why does task submission say the model is unavailable?**

Enable a model provider in “Plugin library” first, and confirm that its credential reference can be read by the system.

**Why is the home conversation history empty?**

Conversation history only shows real task records. It is empty until you run a task.

**Why are settings forms not all expanded immediately?**

Settings use progressive disclosure: key state is visible first, and edit controls open only when you choose them.

**Why is Boss not shown in the employee graph?**

Boss is the user and approval authority, not a dispatched employee.
