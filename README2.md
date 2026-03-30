# ThesisBuddy 面试准备指南

## 一、项目一句话介绍

> **ThesisBuddy 是一款面向本科生的智能论文写作辅助系统**，集成 AI 辅助写作、进度管理、文档管理、日程规划于一体，支持多 API 源接入（DeepSeek/Gemini/OpenAI 等），实现项目级 AI 角色配置与聊天隔离。

---

## 二、技术栈详解

### 前端技术
| 技术 | 版本 | 用途 | 亮点 |
|------|------|------|------|
| React | 19.0 | UI 框架 | 函数式组件 + Hooks 状态管理 |
| TypeScript | 5.8 | 类型系统 | 全类型覆盖，接口定义完善 |
| Tailwind CSS | 4.1 | 样式方案 | 响应式设计，支持三种主题切换 |
| TipTap | 3.20 | 富文本编辑器 | 支持字数统计、占位符提示 |
| Framer Motion | 12.x | 动画库 | 流畅的交互动画 |
| Recharts | 3.7 | 图表库 | 进度可视化展示 |
| react-markdown | 10.1 | Markdown 渲染 | AI 回复格式化显示 |

### 后端技术
| 技术 | 版本 | 用途 | 亮点 |
|------|------|------|------|
| Express.js | 4.21 | Web 框架 | RESTful API 设计 |
| better-sqlite3 | 12.4 | 数据库 | 同步 API，零配置部署 |
| bcryptjs | 3.0 | 密码加密 | 用户安全认证 |
| express-session | 1.19 | 会话管理 | 登录状态持久化 |
| multer | 2.1 | 文件上传 | 头像、文档上传 |
| mammoth | 1.12 | 文档解析 | .docx 内容提取 |

### AI 集成
| API 源 | 用途 | 特点 |
|--------|------|------|
| DeepSeek | 主力模型 | 支持推理模型 R1，性价比高 |
| Google Gemini | 备选模型 | 支持 100 万 token 上下文 |
| OpenAI | 备选模型 | GPT-4o 多模态支持 |
| OpenRouter | API 网关 | 统一接入多种模型 |

---

## 三、核心功能实现详解

### 1. AI 智能写作助手（核心亮点）

#### 1.1 隐藏上下文注入
**实现原理：**
```typescript
// 用户发送消息时，自动拼接隐藏前缀
const hiddenContext = `我是一名本科生，现在正在写「${thesisTitle}」论文的「${docTitle}」文档${stageName ? `（属于「${stageName}」阶段）` : ''}，针对该文档的书写，我有一些问题：`;

// 发送给 API 的完整消息
const apiInput = `${hiddenContext}\n\n${userInput}`;
```

**效果：** 用户无需重复说明背景，AI 自动理解当前写作场景

#### 1.2 项目级聊天隔离
**数据库设计：**
```sql
CREATE TABLE chat_messages (
  id INTEGER PRIMARY KEY,
  user_id INTEGER,          -- 用户隔离
  project_id INTEGER,       -- 项目隔离（核心）
  note_id INTEGER,          -- 文档关联（可选）
  doc_type TEXT,            -- 文档类型
  role TEXT,                -- user/model
  text TEXT,                -- 消息内容
  reasoning TEXT,           -- 推理过程
  created_at DATETIME
);
```

**加载逻辑：**
```typescript
// 按项目 ID 加载聊天记录
const res = await fetch(`/api/chat?project_id=${projectId}`);
// 切换项目时清空当前消息，重新加载
setMessages([]);
loadHistory();
```

#### 1.3 参考文档选择
**实现流程：**
1. 用户勾选其他文档作为参考
2. 加载文档内容（截断至 2000 字符）
3. 拼接到隐藏上下文中发送给 AI

```typescript
let refDocContext = '';
if (selectedRefNoteIds.size > 0) {
  const refDocs: string[] = [];
  projectNotes.forEach(note => {
    if (selectedRefNoteIds.has(note.id)) {
      const content = refDocContents.get(note.id) || '';
      const truncatedContent = content.length > 2000 
        ? content.slice(0, 2000) + '\n...(内容过长，已截断)' 
        : content;
      refDocs.push(`【${note.title}】\n${truncatedContent}`);
    }
  });
  refDocContext = `\n\n以下是本论文的其他相关文档，请作为参考：\n${refDocs.join('\n\n')}\n`;
}
```

#### 1.4 多 API 源适配
**架构设计：**
```typescript
// 统一的聊天选项接口
interface ChatOptions {
  apiSource?: string;      // API 来源
  apiKey?: string;         // API 密钥
  baseUrl?: string;        // 自定义 URL
  model?: string;          // 模型名称
  messages: Message[];     // 消息列表
  temperature?: number;    // 温度参数
  max_tokens?: number;     // 最大长度
  stream?: boolean;        // 流式输出
  // ... 更多参数
}

// 根据 API 源构建不同格式的请求
switch (apiSource) {
  case 'gemini':
    // Gemini 使用 contents + systemInstruction 格式
    body = convertToGeminiFormat(messages);
  case 'deepseek':
  case 'openai':
  default:
    // OpenAI 兼容格式
    body = { model, messages, max_tokens, stream };
}
```

---

### 2. 文档与进度管理

#### 2.1 阶段化管理
**四个阶段：**
- 开题报告 (proposal)
- 文献综述 (literature_review)
- 外文翻译 (translation)
- 论文初稿 (thesis_draft)

#### 2.2 文档-阶段双向关联
**数据库设计：**
```sql
-- 文档表
CREATE TABLE notes (
  id INTEGER PRIMARY KEY,
  user_id INTEGER,
  project_id INTEGER,
  title TEXT,
  content TEXT,
  doc_type TEXT,        -- 文档类型（对应阶段）
  created_at DATETIME
);

-- 文档-进度关联表
CREATE TABLE note_progress (
  id INTEGER PRIMARY KEY,
  note_id INTEGER REFERENCES notes(id) ON DELETE CASCADE,
  progress_id INTEGER REFERENCES progress(id) ON DELETE CASCADE
);
```

#### 2.3 智能统计
**实现逻辑：**
```typescript
// 统计每个阶段的文档数和总字数
const progressWithStats = progressList.map(p => {
  const relatedNotes = notes.filter(n => 
    noteProgress.some(np => 
      np.progress_id === p.id && np.note_id === n.id
    )
  );
  return {
    ...p,
    doc_count: relatedNotes.length,
    total_chars: relatedNotes.reduce((sum, n) => 
      sum + (n.content?.length || 0), 0
    )
  };
});
```

---

### 3. 用户系统

#### 3.1 认证流程
**登录逻辑：**
```typescript
// 使用学号登录（非用户名）
const user = db.prepare(
  "SELECT * FROM users WHERE student_id = ?"
).get(student_id);

// 密码验证
const isValid = await bcrypt.compare(password, user.password);

// 创建会话
req.session.userId = user.id;
```

#### 3.2 头像上传
**实现流程：**
```typescript
// 1. 前端上传
const formData = new FormData();
formData.append('avatar', file);
await fetch('/api/user/avatar', { method: 'POST', body: formData });

// 2. 后端处理
const newFileName = `avatar_${userId}_${Date.now()}${ext}`;
fs.renameSync(file.path, `uploads/${newFileName}`);

// 3. 更新数据库
db.prepare("UPDATE users SET avatar = ? WHERE id = ?")
  .run(`/uploads/${newFileName}`, userId);
```

---

### 4. 日程管理

#### 4.1 AI 自动解析
**实现原理：**
```typescript
// 专门的日程解析 AI 角色
const calendarCharacter = {
  systemPrompt: `你是一个专门解析日程安排的AI助手。
输出格式必须是 JSON：
{
  "events": [
    { "title": "任务标题", "date": "YYYY-MM-DD", "type": "task|milestone|meeting" }
  ]
}`,
  temperature: 0.3,  // 低温度保证格式稳定
};

// 解析用户输入
const result = await chatService.chat({
  messages: [{ role: 'user', content: userInput }]
});

// 自动创建日历事件
const events = JSON.parse(result.content).events;
events.forEach(e => createCalendarEvent(e));
```

---

## 四、技术难点与解决方案

### 难点 1：AI 上下文管理
**问题：** 用户每次发消息都要重复说明"我在写什么论文、什么文档"

**解决方案：** 设计隐藏上下文注入机制
- 在用户消息前自动拼接论文标题、文档名称、阶段信息
- 用户界面只显示原始输入，AI 收到的是完整上下文
- 切换文档时自动更新上下文内容

### 难点 2：聊天记录隔离
**问题：** 不同论文项目的聊天记录混在一起

**解决方案：** 项目级隔离设计
- 数据库按 project_id 存储消息
- 切换项目时清空当前聊天状态
- 使用 AbortController 取消未完成的请求，避免竞态条件

### 难点 3：多 API 源适配
**问题：** 不同 AI 厂商的 API 格式差异大

**解决方案：** 统一封装层
- 定义统一的 ChatOptions 接口
- 内部根据 apiSource 转换为对应格式
- Gemini 使用 contents 格式，OpenAI 系列使用 messages 格式

### 难点 4：文档导入解析
**问题：** .doc 格式报错，.docx 无反应

**解决方案：**
- 限制只支持 .docx 格式（mammoth.js 只支持 OpenXML）
- 添加详细的错误日志定位问题
- 文件大小限制 10MB，防止内存溢出

### 难点 5：主题适配
**问题：** 暗色模式下黑色文字看不清

**解决方案：**
- 所有组件动态响应 theme 状态
- 使用 CSS 变量或条件类名
- 三种主题：light / dark / sepia

---

## 五、面试常见问题与回答

### Q1: 这个项目最大的亮点是什么？
> 最大亮点是**项目级 AI 角色系统**和**隐藏上下文注入**。每个论文项目可以配置独立的 AI 学伴，有自己的性格、系统提示词和生成参数。同时，用户发送消息时会自动附加当前论文和文档的背景信息，让 AI 始终理解用户在问什么，无需重复说明。这种设计让 AI 真正成为"懂你"的写作助手。

### Q2: 为什么选择 SQLite 而不是 MySQL？
> 这个项目是单机部署的个人工具，SQLite 完全满足需求：
> 1. **零配置**：无需安装数据库服务，开箱即用
> 2. **轻量级**：整个数据库就是一个文件，备份迁移方便
> 3. **性能足够**：better-sqlite3 是同步 API，性能优秀
> 4. **适合场景**：单用户、读多写少、数据量可控

### Q3: 隐藏上下文是怎么实现的？
> 在前端发送消息前，我会自动拼接一段前缀：
> ```
> 我是一名本科生，现在正在写「论文标题」的「文档名称」文档（属于「阶段名称」阶段），针对该文档的书写，我有一些问题：【用户输入】
> ```
> 这段前缀不会显示在聊天界面，但会实际发送给 AI。切换文档时，前缀内容自动更新。

### Q4: 聊天记录隔离怎么做的？
> 数据库的 chat_messages 表有 project_id 字段，加载聊天记录时只查询当前项目的消息。切换项目时：
> 1. 立即清空当前消息列表，避免显示旧项目内容
> 2. 使用 AbortController 取消未完成的历史加载请求
> 3. 重新加载新项目的聊天记录
> 这样实现了类似"切换 QQ 好友"的效果。

### Q5: 多 API 源适配有什么难点？
> 不同厂商的 API 格式差异很大：
> - OpenAI/DeepSeek 使用 `messages` 数组格式
> - Gemini 使用 `contents` + `systemInstruction` 格式
> - 推理模型（R1/o1）不支持 temperature 参数
> 
> 我封装了一个 ChatService 类，统一对外暴露 chat 方法，内部根据 apiSource 参数转换请求格式。这样上层组件完全不需要关心底层差异。

### Q6: 流式输出是怎么实现的？
> 使用 Server-Sent Events (SSE) 协议：
> 1. 后端设置 `Content-Type: text/event-stream`
> 2. 读取 AI API 的流式响应，逐块发送给前端
> 3. 前端使用 ReadableStream 读取，实时更新 UI
> 4. 数据格式：`data: {"choices":[{"delta":{"content":"..."}}]}\n\n`

### Q7: 项目中有哪些安全考虑？
> 1. **密码加密**：使用 bcryptjs 加密存储，不存明文
> 2. **会话管理**：express-session 管理登录状态
> 3. **权限验证**：所有 API 都有 requireAuth 中间件
> 4. **文件上传**：限制文件类型和大小（2MB）
> 5. **隐私保护**：真实姓名不在界面直接显示

### Q8: 如果让你优化这个项目，你会怎么做？
> 1. **前端**：引入状态管理库（Zustand），优化组件性能
> 2. **后端**：添加日志系统、错误监控、API 限流
> 3. **AI**：支持更多模型、添加 Prompt 模板库
> 4. **功能**：文档版本管理、协作编辑、导出 PDF
> 5. **部署**：Docker 容器化、CI/CD 流程

---

## 六、项目数据与成果

### 代码统计
- **前端代码**：约 3000+ 行 TypeScript/TSX
- **后端代码**：约 1500+ 行 TypeScript
- **类型定义**：约 600+ 行，完整覆盖所有数据结构
- **组件数量**：7 个核心组件

### 功能覆盖
- ✅ 用户认证（注册、登录、密码修改）
- ✅ 项目管理（创建、切换、删除）
- ✅ 文档管理（创建、编辑、删除、导入、导出）
- ✅ AI 聊天（多源接入、流式输出、上下文注入）
- ✅ 进度管理（阶段统计、完成标记）
- ✅ 日程管理（AI 解析、日历视图）
- ✅ 主题切换（明亮、暗色、护眼）

### 技术亮点
1. **项目级 AI 角色系统**：每个论文独立配置
2. **隐藏上下文注入**：用户无感知的智能体验
3. **多 API 源统一封装**：一套代码适配多种 AI
4. **流式输出**：实时显示 AI 回复
5. **主题系统**：完整的三主题适配

---

## 七、项目演示流程

### 推荐演示顺序
1. **登录页面** → 展示学号登录、简洁 UI
2. **创建项目** → 填写论文标题、研究领域
3. **配置 AI** → 选择 API 源、模型、设置角色性格
4. **写作工作台** → 创建文档、TipTap 编辑器
5. **AI 聊天** → 发送消息，展示上下文自动注入
6. **切换文档** → 展示上下文自动变化
7. **参考文档** → 勾选其他文档，展示 AI 结合分析
8. **导入文档** → 上传 .docx，展示阶段关联
9. **进度管理** → 展示阶段统计（文档数 + 字数）
10. **日历视图** → 让 AI 解析"下周三交开题报告"

### 演示话术
> "这是一个完整的论文写作辅助系统。我先登录，然后创建一个新的论文项目。配置好 AI 后，进入写作工作台，这里有一个富文本编辑器。当我切换到这个文档时，AI 会自动知道我在写什么——您看，我只需要问'这段话怎么改'，AI 就能给出针对性的建议，因为我设计了隐藏上下文机制..."

---

## 八、总结

ThesisBuddy 是一个**功能完整、技术扎实**的全栈项目：

- **前端**：React 19 + TypeScript + Tailwind，组件化架构清晰
- **后端**：Express + SQLite，RESTful API 设计规范
- **AI 集成**：多源适配、流式输出、上下文管理
- **用户体验**：主题切换、响应式设计、流畅动画

核心创新点是**让 AI 真正理解用户的写作场景**，通过隐藏上下文和项目级角色配置，实现了"懂你"的智能助手体验。
