# ThesisBuddy - 本科生论文智能学伴系统

一款面向本科生的智能论文写作辅助系统，集成 AI 辅助写作、进度管理、文档管理、日程规划于一体，支持多 API 源接入（DeepSeek/Gemini/OpenAI 等）。

## 核心亮点

- **项目级 AI 角色系统**：每个论文项目可配置独立的 AI 学伴，拥有专属的性格、系统提示词和生成参数
- **隐藏上下文注入**：AI 自动理解当前写作场景，用户无需重复说明背景
- **聊天记录隔离**：不同论文项目的对话完全隔离，切换项目自动切换聊天历史
- **多 API 源适配**：统一封装层，一套代码适配 DeepSeek、Gemini、OpenAI 等多种 AI 服务
- **流式输出**：实时显示 AI 回复，体验流畅

## 技术栈

### 前端
| 技术 | 版本 | 用途 |
|------|------|------|
| React | 19.0 | UI 框架 |
| TypeScript | 5.8 | 类型系统 |
| Tailwind CSS | 4.1 | 样式方案 |
| TipTap | 3.20 | 富文本编辑器 |
| Framer Motion | 12.x | 动画库 |
| Recharts | 3.7 | 图表库 |

### 后端
| 技术 | 版本 | 用途 |
|------|------|------|
| Express.js | 4.21 | Web 框架 |
| better-sqlite3 | 12.4 | 数据库 |
| bcryptjs | 3.0 | 密码加密 |
| express-session | 1.19 | 会话管理 |
| multer | 2.1 | 文件上传 |
| mammoth | 1.12 | 文档解析 |

## 功能模块

### 1. AI 智能写作助手
- 隐藏上下文注入：自动附加论文标题、文档名称、阶段信息
- 参考文档选择：勾选其他文档作为 AI 分析的参考
- AI 润色建议：一键获取写作改进建议
- 结构检查：分析论文结构和逻辑

### 2. 文档与进度管理
- 四阶段管理：开题报告、文献综述、外文翻译、论文初稿
- 文档导入导出：支持 .docx 格式
- 智能统计：每个阶段显示文档数和总字数
- 阶段完成标记

### 3. 用户系统
- 学号登录
- 头像上传
- 密码修改（需验证真实姓名和旧密码）
- 三种主题切换（明亮、暗色、护眼）

### 4. 日程管理
- AI 自动解析日程
- 日历视图
- 任务提醒

## 项目截图

> 以下截图需要自行补充：

### 登录页面
`![登录页面](./screenshots/login.png)`
> 建议截图内容：展示学号登录界面，体现简洁的 UI 设计

### 主界面
`![主界面](./screenshots/dashboard.png)`
> 建议截图内容：展示论文工作台整体布局，包含侧边栏、编辑区、AI 聊天

### AI 聊天
`![AI聊天](./screenshots/chat.png)`
> 建议截图内容：展示与 AI 的对话，体现上下文自动注入效果

### 进度管理
`![进度管理](./screenshots/progress.png)`
> 建议截图内容：展示四个阶段的进度统计，文档数和字数

### 设置页面
`![设置页面](./screenshots/settings.png)`
> 建议截图内容：展示 AI 角色配置、API 设置、主题切换

### 日历视图
`![日历视图](./screenshots/calendar.png)`
> 建议截图内容：展示日程管理和 AI 解析功能

## 安装说明

### 环境要求
- Node.js >= 18.0
- npm >= 9.0

### 安装步骤

```bash
# 1. 克隆项目
git clone https://github.com/your-username/thesisbuddy.git
cd thesisbuddy

# 2. 安装依赖
npm install

# 3. 配置环境变量（可选）
# 创建 .env 文件，配置以下内容：
# API_SOURCE=deepseek
# LLM_MODEL=deepseek-chat
# LLM_TIMEOUT_MS=120000

# 4. 启动开发服务器
npm run dev

# 5. 浏览器访问
# http://localhost:3000
```

### 生产环境部署

```bash
# 构建前端
npm run build

# 启动生产服务器
npm run preview
```

### 配置 AI 服务

1. 进入系统后，点击右上角「设置」
2. 选择 API 源（DeepSeek / Gemini / OpenAI / OpenRouter）
3. 填写 API Key
4. 选择模型
5. 点击「测试连接」验证配置

## 项目结构

```
thesisbuddy/
├── src/                    # 前端源码
│   ├── components/         # React 组件
│   │   ├── AuthView.tsx       # 登录注册
│   │   ├── CalendarView.tsx   # 日历视图
│   │   ├── ChatSidebar.tsx    # AI 聊天
│   │   ├── ProgressDashboard.tsx  # 进度管理
│   │   ├── SettingsView.tsx   # 设置页面
│   │   ├── ThesisEditor.tsx   # 文档编辑
│   │   └── Toast.tsx          # 提示组件
│   ├── App.tsx             # 主组件
│   ├── main.tsx            # 入口文件
│   └── types.ts            # 类型定义
├── server/                 # 后端源码
│   └── chatService.ts      # AI 服务封装
├── server.ts               # Express 服务入口
├── thesis.db               # SQLite 数据库（自动生成）
├── uploads/                # 上传文件目录（自动生成）
├── package.json
├── tsconfig.json
└── vite.config.ts
```

## 后续优化计划

### 数据库升级（重要）

当前使用 SQLite，适合单机演示和开发测试。后续计划迁移至 PostgreSQL：

**迁移原因：**
- SQLite 只支持单写，多用户并发写入会锁死
- PostgreSQL 支持连接池，适合 Web 服务
- 支持更复杂查询和索引优化

**迁移方案：**
```typescript
// 当前：better-sqlite3
import Database from 'better-sqlite3';
const db = new Database('thesis.db');

// 迁移后：pg + 连接池
import { Pool } from 'pg';
const pool = new Pool({
  host: 'localhost',
  database: 'thesisbuddy',
  max: 20,
});
```

**数据库优化：**
- 添加常用查询索引
- 引入 Redis 缓存热点数据
- 配置主从读写分离

### 架构升级

```
当前架构（单机）：
用户 → Node.js → SQLite

目标架构（分布式）：
用户 → Nginx → Node.js 集群 → PostgreSQL (主从)
                      ↓
                   Redis (缓存)
                      ↓
                  OSS (文件存储)
```

### 功能扩展

- [ ] 文档版本管理
- [ ] 多人协作编辑
- [ ] PDF 导出
- [ ] 论文查重接口
- [ ] 移动端适配
- [ ] Docker 容器化部署
- [ ] CI/CD 自动化流程

### 安全增强

- [ ] API Key 加密存储
- [ ] 操作日志审计
- [ ] 接口限流防护
- [ ] HTTPS 强制跳转

## 常见问题

### Q: 启动报错 "Cannot find module"？
A: 请确保已执行 `npm install` 安装所有依赖。

### Q: AI 聊天无响应？
A: 请检查设置页面是否已正确配置 API Key。

### Q: 文档导入失败？
A: 目前仅支持 .docx 格式，不支持 .doc 格式。

### Q: 数据库文件在哪里？
A: SQLite 数据库文件 `thesis.db` 在项目根目录，首次运行自动创建。

## 开源协议

MIT License

## 作者

本科生毕业设计项目

---

如果这个项目对你有帮助，欢迎 Star ⭐
