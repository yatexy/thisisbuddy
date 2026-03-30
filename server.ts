import express from "express";
import { createServer as createViteServer } from "vite";
import path from "path";
import { fileURLToPath } from "url";
import { randomUUID } from "crypto";
import Database from "better-sqlite3";
import session from "express-session";
import cookieParser from "cookie-parser";
import bcrypt from "bcryptjs";
import dotenv from "dotenv";
import rateLimit from "express-rate-limit";
import multer from "multer";
import mammoth from "mammoth";
import fs from "fs";

// 导入新的 chatService
import { chatService, API_SOURCES, buildSystemPrompt, Message } from "./server/chatService.js";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// 配置 multer 用于文件上传
const upload = multer({ 
  dest: 'uploads/',
  limits: { fileSize: 10 * 1024 * 1024 } // 10MB 限制
});

const db = new Database("thesis.db");

declare module 'express-session' {
  interface SessionData {
    userId: any;
  }
}

// 数据库迁移
const projectsTableInfo = db.pragma("table_info(projects)") as any[];
const hasUserIdInProjects = projectsTableInfo.some(col => col.name === 'user_id');

if (!hasUserIdInProjects && projectsTableInfo.length > 0) {
  console.log("正在迁移数据库：为表添加 user_id 字段...");
  try {
    db.transaction(() => {
      db.exec("ALTER TABLE projects ADD COLUMN user_id INTEGER REFERENCES users(id)");
      db.exec("ALTER TABLE progress ADD COLUMN user_id INTEGER REFERENCES users(id)");
      db.exec("ALTER TABLE notes ADD COLUMN user_id INTEGER REFERENCES users(id)");
      db.exec("ALTER TABLE chat_messages ADD COLUMN user_id INTEGER REFERENCES users(id)");
      db.exec("ALTER TABLE calendar_events ADD COLUMN user_id INTEGER REFERENCES users(id)");
    })();
  } catch (e) {
    console.error("数据库迁移失败", e);
  }
}

// 数据库迁移：为 chat_messages 表添加缺失的列
try {
  const chatMessagesTableInfo = db.pragma("table_info(chat_messages)") as any[];
  
  // 检查并添加 doc_type 列
  if (!chatMessagesTableInfo.some(col => col.name === 'doc_type')) {
    console.log("正在为 chat_messages 表添加 doc_type 列...");
    db.exec("ALTER TABLE chat_messages ADD COLUMN doc_type TEXT DEFAULT 'thesis_draft'");
  }
  
  // 检查并添加 reasoning 列
  if (!chatMessagesTableInfo.some(col => col.name === 'reasoning')) {
    console.log("正在为 chat_messages 表添加 reasoning 列...");
    db.exec("ALTER TABLE chat_messages ADD COLUMN reasoning TEXT");
  }
  
  // 检查并添加 note_id 列
  if (!chatMessagesTableInfo.some(col => col.name === 'note_id')) {
    console.log("正在为 chat_messages 表添加 note_id 列...");
    db.exec("ALTER TABLE chat_messages ADD COLUMN note_id INTEGER REFERENCES notes(id)");
  }
} catch (e) {
  console.error("chat_messages 表迁移失败", e);
}

// 数据库迁移：为已存在的数据库添加新表
try {
  // 检查 user_settings 表是否存在
  const userSettingsTableInfo = db.pragma("table_info(user_settings)") as any[];
  if (userSettingsTableInfo.length === 0) {
    console.log("正在创建 user_settings 表...");
    db.exec(`
      CREATE TABLE user_settings (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER UNIQUE REFERENCES users(id),
        settings_json TEXT NOT NULL DEFAULT '{}',
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);
    console.log("user_settings 表创建成功");
  }
} catch (e) {
  console.error("数据库迁移失败", e);
}

// 数据库迁移：为 users 表添加 avatar 字段
try {
  const usersTableInfo = db.pragma("table_info(users)") as any[];
  if (!usersTableInfo.some(col => col.name === 'avatar')) {
    console.log("正在为 users 表添加 avatar 列...");
    db.exec("ALTER TABLE users ADD COLUMN avatar TEXT");
  }
} catch (e) {
  console.error("users 表迁移失败", e);
}

// 初始化数据库表结构
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT UNIQUE NOT NULL,
    password TEXT NOT NULL,
    student_id TEXT NOT NULL,
    name TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS user_settings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER UNIQUE REFERENCES users(id),
    settings_json TEXT NOT NULL DEFAULT '{}',
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS projects (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER REFERENCES users(id),
    title TEXT NOT NULL,
    student_name TEXT,
    research_area TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS progress (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER REFERENCES users(id),
    project_id INTEGER REFERENCES projects(id),
    title TEXT NOT NULL,
    status TEXT DEFAULT 'pending',
    start_date TEXT,
    end_date TEXT,
    progress INTEGER DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS notes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER REFERENCES users(id),
    project_id INTEGER REFERENCES projects(id),
    title TEXT,
    content TEXT,
    doc_type TEXT DEFAULT 'thesis_draft',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS chat_messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER REFERENCES users(id),
    project_id INTEGER REFERENCES projects(id),
    note_id INTEGER REFERENCES notes(id),
    doc_type TEXT NOT NULL,
    role TEXT NOT NULL,
    text TEXT NOT NULL,
    reasoning TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS calendar_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER REFERENCES users(id),
    project_id INTEGER REFERENCES projects(id),
    title TEXT NOT NULL,
    description TEXT,
    event_date TEXT NOT NULL,
    event_type TEXT DEFAULT 'task',
    source_text TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS note_progress (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    note_id INTEGER REFERENCES notes(id) ON DELETE CASCADE,
    progress_id INTEGER REFERENCES progress(id) ON DELETE CASCADE,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );
`);

async function startServer() {
  const app = express();
  const PORT = process.env.PORT ? parseInt(process.env.PORT) : 3000;

  app.set('trust proxy', 1);
  app.use(express.json());
  app.use(cookieParser());
  
  // 静态文件服务 - uploads目录
  app.use('/uploads', express.static(path.join(__dirname, 'uploads')));
  
  // 速率限制
  const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 100,
    message: { error: "请求过于频繁，请稍后再试" },
    standardHeaders: true,
    legacyHeaders: false,
  });

  const aiLimiter = rateLimit({
    windowMs: 60 * 60 * 1000,
    max: 50,
    message: { error: "AI 调用额度已达上限，请一小时后再试" },
    standardHeaders: true,
    legacyHeaders: false,
  });

  app.use("/api/", apiLimiter);
  app.use("/api/ai/", aiLimiter);

  app.use(session({
    secret: process.env.SESSION_SECRET || "thesis-buddy-secret",
    resave: false,
    saveUninitialized: false,
    proxy: true,
    cookie: { 
      secure: process.env.NODE_ENV === "production",
      sameSite: process.env.NODE_ENV === "production" ? 'none' : 'lax',
      httpOnly: true,
      maxAge: 1000 * 60 * 60 * 24 * 7
    }
  }));

  const requireAuth = (req: any, res: any, next: any) => {
    next();
  };

  // --- 身份验证相关接口 ---
  app.post("/api/register", async (req, res) => {
    const { username, password, student_id, name } = req.body;
    
    if (!username || !password || !student_id || !name) {
      return res.status(400).json({ error: "所有字段都是必填的" });
    }

    if (student_id.length !== 7 || !/^\d+$/.test(student_id)) {
      return res.status(400).json({ error: "学号必须是 7 位数字" });
    }

    try {
      const hashedPassword = await bcrypt.hash(password, 10);
      const result = db.prepare("INSERT INTO users (username, password, student_id, name) VALUES (?, ?, ?, ?)").run(username, hashedPassword, student_id, name);
      const userId = Number(result.lastInsertRowid);
      req.session.userId = userId;
      res.json({ success: true, user: { id: userId, username, student_id, name } });
    } catch (e: any) {
      if (e.message.includes("UNIQUE constraint failed")) {
        return res.status(400).json({ error: "用户名已存在" });
      }
      res.status(500).json({ error: "注册失败" });
    }
  });

  app.post("/api/login", async (req, res) => {
    const { student_id, password } = req.body;
    const user = db.prepare("SELECT * FROM users WHERE student_id = ?").get(student_id) as any;
    
    if (!user || !(await bcrypt.compare(password, user.password))) {
      return res.status(401).json({ error: "学号或密码错误" });
    }

    req.session.userId = user.id;
    res.json({ 
      success: true, 
      user: { 
        id: user.id, 
        username: user.username, 
        student_id: user.student_id, 
        name: user.name,
        avatar: user.avatar
      } 
    });
  });

  app.get("/api/me", (req, res) => {
    if (!req.session.userId) {
      return res.status(401).json({ error: '未登录' });
    }
    
    const user = db.prepare("SELECT id, username, student_id, name, avatar FROM users WHERE id = ?").get(req.session.userId) as any;
    if (!user) {
      return res.status(401).json({ error: '用户不存在' });
    }
    
    res.json(user);
  });

  // 更新用户信息
  app.put("/api/user/profile", async (req, res) => {
    if (!req.session.userId) {
      return res.status(401).json({ error: '未登录' });
    }

    const { username, avatar } = req.body;

    if (!username || !username.trim()) {
      return res.status(400).json({ error: '用户名不能为空' });
    }

    try {
      // 检查用户名是否已被其他用户使用
      const existingUser = db.prepare("SELECT id FROM users WHERE username = ? AND id != ?").get(username.trim(), req.session.userId) as any;
      if (existingUser) {
        return res.status(400).json({ error: '用户名已被使用' });
      }

      db.prepare("UPDATE users SET username = ?, avatar = ? WHERE id = ?").run(username.trim(), avatar || null, req.session.userId);
      
      res.json({ 
        success: true, 
        user: { 
          username: username.trim(), 
          avatar: avatar || null 
        } 
      });
    } catch (e: any) {
      console.error('更新用户信息失败:', e);
      res.status(500).json({ error: '更新失败' });
    }
  });

  // 修改密码
  app.put("/api/user/password", async (req, res) => {
    if (!req.session.userId) {
      return res.status(401).json({ error: '未登录' });
    }

    const { name, oldPassword, newPassword } = req.body;

    if (!name || !oldPassword || !newPassword) {
      return res.status(400).json({ error: '请填写完整信息' });
    }

    if (newPassword.length < 6) {
      return res.status(400).json({ error: '新密码至少6位' });
    }

    try {
      const user = db.prepare("SELECT * FROM users WHERE id = ?").get(req.session.userId) as any;
      if (!user) {
        return res.status(401).json({ error: '用户不存在' });
      }

      // 验证真实姓名
      if (user.name !== name.trim()) {
        return res.status(400).json({ error: '姓名不正确' });
      }

      // 验证旧密码
      if (!(await bcrypt.compare(oldPassword, user.password))) {
        return res.status(400).json({ error: '旧密码不正确' });
      }

      // 更新密码
      const hashedPassword = await bcrypt.hash(newPassword, 10);
      db.prepare("UPDATE users SET password = ? WHERE id = ?").run(hashedPassword, req.session.userId);

      res.json({ success: true, message: '密码修改成功' });
    } catch (e: any) {
      console.error('修改密码失败:', e);
      res.status(500).json({ error: '修改失败' });
    }
  });

  // 上传头像
  app.post("/api/user/avatar", requireAuth, upload.single('avatar'), async (req, res) => {
    try {
      const file = req.file;
      
      if (!file) {
        return res.status(400).json({ error: '未找到上传文件' });
      }

      // 检查文件类型
      const allowedMimeTypes = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
      if (!allowedMimeTypes.includes(file.mimetype)) {
        fs.unlinkSync(file.path);
        return res.status(400).json({ error: '只支持 JPG、PNG、GIF、WEBP 格式的图片' });
      }

      // 检查文件大小 (2MB)
      if (file.size > 2 * 1024 * 1024) {
        fs.unlinkSync(file.path);
        return res.status(400).json({ error: '图片大小不能超过 2MB' });
      }

      // 生成新文件名
      const ext = path.extname(file.originalname).toLowerCase() || '.jpg';
      const newFileName = `avatar_${req.session.userId}_${Date.now()}${ext}`;
      const newPath = path.join('uploads', newFileName);

      // 重命名文件
      fs.renameSync(file.path, newPath);

      // 返回可访问的URL
      const avatarUrl = `/uploads/${newFileName}`;

      // 更新数据库
      db.prepare("UPDATE users SET avatar = ? WHERE id = ?").run(avatarUrl, req.session.userId);

      res.json({ success: true, avatarUrl });
    } catch (e: any) {
      console.error('上传头像失败:', e);
      res.status(500).json({ error: '上传失败' });
    }
  });

  // --- 用户设置相关接口 ---
  
  // 获取用户设置
  app.get("/api/settings", (req, res) => {
    if (!req.session.userId) {
      return res.status(401).json({ error: '未登录' });
    }
    
    // 兼容 settings 和 settings_json 两种列名
    const row = db.prepare("SELECT settings FROM user_settings WHERE user_id = ?").get(req.session.userId) as any;
    
    console.log('[DEBUG] 获取设置 - userId:', req.session.userId, 'row:', row ? 'found' : 'not found');
    
    if (row) {
      try {
        const settings = JSON.parse(row.settings || '{}');
        console.log('[DEBUG] 返回设置:', Object.keys(settings));
        res.json(settings);
      } catch {
        res.json({});
      }
    } else {
      res.json({});
    }
  });

  // 保存用户设置
  app.post("/api/settings", (req, res) => {
    if (!req.session.userId) {
      return res.status(401).json({ error: '未登录' });
    }
    
    const settingsJson = JSON.stringify(req.body);
    console.log('[DEBUG] 保存设置 - userId:', req.session.userId, 'keys:', Object.keys(req.body));
    
    try {
      // 兼容 settings 和 settings_json 两种列名
      db.prepare(`
        INSERT INTO user_settings (user_id, settings, updated_at) 
        VALUES (?, ?, CURRENT_TIMESTAMP)
        ON CONFLICT(user_id) DO UPDATE SET 
          settings = excluded.settings,
          updated_at = CURRENT_TIMESTAMP
      `).run(req.session.userId, settingsJson);
      
      console.log('[DEBUG] 保存成功');
      res.json({ success: true });
    } catch (error) {
      console.error('保存设置失败:', error);
      res.status(500).json({ error: '保存设置失败' });
    }
  });

  app.post("/api/logout", (req, res) => {
    req.session.destroy(() => {
      res.json({ success: true });
    });
  });

  // --- 业务逻辑相关接口 ---
  app.get("/api/projects", requireAuth, (req, res) => {
    const data = db.prepare("SELECT * FROM projects WHERE user_id = ? ORDER BY created_at DESC").all(req.session.userId);
    res.json(data);
  });

  // 最大项目数量限制
  const MAX_PROJECTS_PER_USER = 3;

  app.post("/api/projects", requireAuth, (req, res) => {
    const { title, student_name, research_area, custom_stages } = req.body;
    
    // 检查项目数量限制
    const existingProjects = db.prepare("SELECT COUNT(*) as count FROM projects WHERE user_id = ?").get(req.session.userId) as { count: number };
    if (existingProjects.count >= MAX_PROJECTS_PER_USER) {
      return res.status(400).json({ error: `每个用户最多只能创建 ${MAX_PROJECTS_PER_USER} 个论文项目` });
    }
    
    try {
      const project = db.transaction(() => {
        const result = db.prepare("INSERT INTO projects (user_id, title, student_name, research_area) VALUES (?, ?, ?, ?)").run(req.session.userId, title || '新论文项目', student_name || '', research_area || '');
        const pid = Number(result.lastInsertRowid);

        const now = new Date();
        const formatDate = (d: Date) => d.toISOString().split('T')[0];
        
        const stages = custom_stages || [
          { title: "选题与开题", days: 14 },
          { title: "文献综述", days: 30 },
          { title: "研究方法论证", days: 15 },
          { title: "实验与数据分析", days: 45 },
          { title: "论文初稿撰写", days: 30 },
          { title: "定稿与答辩", days: 15 }
        ];

        const insertProgress = db.prepare("INSERT INTO progress (user_id, project_id, title, status, start_date, end_date, progress) VALUES (?, ?, ?, ?, ?, ?, ?)");
        
        let currentStart = new Date(now);
        for (const stage of stages) {
          const currentEnd = new Date(currentStart);
          currentEnd.setDate(currentEnd.getDate() + (stage.days || 14));
          insertProgress.run(req.session.userId, pid, stage.title, "pending", formatDate(currentStart), formatDate(currentEnd), 0);
          currentStart = new Date(currentEnd);
          currentStart.setDate(currentStart.getDate() + 1);
        }

        const insertNote = db.prepare("INSERT INTO notes (user_id, project_id, title, doc_type, content) VALUES (?, ?, ?, ?, ?)");
        insertNote.run(req.session.userId, pid, "开题报告", "proposal", "");
        insertNote.run(req.session.userId, pid, "文献综述", "literature_review", "");
        insertNote.run(req.session.userId, pid, "文献翻译", "translation", "");
        insertNote.run(req.session.userId, pid, "论文初稿", "thesis_draft", "");

        return db.prepare("SELECT * FROM projects WHERE id = ?").get(pid);
      })();

      res.json(project);
    } catch (error) {
      console.error('创建项目出错:', error);
      res.status(500).json({ error: "创建项目失败，请稍后再试" });
    }
  });

  app.patch("/api/progress/:id", requireAuth, (req, res) => {
    const { id } = req.params;
    const { title, progress, status } = req.body;
    
    const updates: string[] = [];
    const params: any[] = [];
    
    if (title !== undefined) {
      updates.push("title = ?");
      params.push(title);
    }
    if (progress !== undefined) {
      updates.push("progress = ?");
      params.push(progress);
    }
    if (status !== undefined) {
      updates.push("status = ?");
      params.push(status);
    }
    
    if (updates.length === 0) return res.json({ success: true });
    
    params.push(id, req.session.userId);
    db.prepare(`UPDATE progress SET ${updates.join(", ")} WHERE id = ? AND user_id = ?`).run(...params);
    res.json({ success: true });
  });

  app.post("/api/projects/:id/progress-item", requireAuth, (req, res) => {
    const { id } = req.params;
    const { title } = req.body;
    
    const lastStage = db.prepare("SELECT end_date FROM progress WHERE project_id = ? AND user_id = ? ORDER BY id DESC LIMIT 1").get(id, req.session.userId) as { end_date: string } | undefined;
    
    let startDate = new Date();
    if (lastStage) {
      startDate = new Date(lastStage.end_date);
      startDate.setDate(startDate.getDate() + 1);
    }
    
    const endDate = new Date(startDate);
    endDate.setDate(endDate.getDate() + 14);
    
    const formatDate = (d: Date) => d.toISOString().split('T')[0];
    
    const result = db.prepare("INSERT INTO progress (user_id, project_id, title, status, start_date, end_date, progress) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .run(req.session.userId, id, title || "新阶段", "pending", formatDate(startDate), formatDate(endDate), 0);
      
    res.json({ id: Number(result.lastInsertRowid) });
  });

  app.delete("/api/progress/:id", requireAuth, (req, res) => {
    const { id } = req.params;
    db.prepare("DELETE FROM progress WHERE id = ? AND user_id = ?").run(id, req.session.userId);
    res.json({ success: true });
  });

  // 删除论文项目及其所有关联数据
  app.delete("/api/projects/:id", requireAuth, (req, res) => {
    const { id } = req.params;
    const userId = req.session.userId;
    
    // 验证项目属于当前用户
    const project = db.prepare("SELECT * FROM projects WHERE id = ? AND user_id = ?").get(id, userId);
    if (!project) {
      return res.status(404).json({ error: "项目不存在或无权删除" });
    }

    try {
      db.transaction(() => {
        // 删除项目的所有进度阶段
        db.prepare("DELETE FROM progress WHERE project_id = ? AND user_id = ?").run(id, userId);
        
        // 删除项目的所有笔记
        db.prepare("DELETE FROM notes WHERE project_id = ? AND user_id = ?").run(id, userId);
        
        // 删除项目的所有聊天记录
        db.prepare("DELETE FROM chat_messages WHERE project_id = ? AND user_id = ?").run(id, userId);
        
        // 删除项目的所有日程事件
        db.prepare("DELETE FROM calendar_events WHERE project_id = ? AND user_id = ?").run(id, userId);
        
        // 最后删除项目本身
        db.prepare("DELETE FROM projects WHERE id = ? AND user_id = ?").run(id, userId);
      })();
      
      res.json({ success: true, message: "项目已删除" });
    } catch (error) {
      console.error('删除项目出错:', error);
      res.status(500).json({ error: "删除项目失败" });
    }
  });

  app.get("/api/projects/:id/progress", requireAuth, (req, res) => {
    const { id } = req.params;
    const data = db.prepare("SELECT * FROM progress WHERE project_id = ? AND user_id = ? ORDER BY id ASC").all(id, req.session.userId);
    res.json(data);
  });

  app.get("/api/notes", requireAuth, (req, res) => {
    const { id, project_id } = req.query;
    
    if (id) {
      const data = db.prepare("SELECT * FROM notes WHERE id = ? AND user_id = ?").get(id, req.session.userId);
      return res.json(data || null);
    } else {
      let targetProjectId: any = project_id;
      if (!targetProjectId) {
        const latestProject = db.prepare("SELECT id FROM projects WHERE user_id = ? ORDER BY created_at DESC LIMIT 1").get(req.session.userId) as { id: number } | undefined;
        targetProjectId = latestProject?.id;
      }
      if (!targetProjectId) return res.json([]);
      const data = db.prepare("SELECT * FROM notes WHERE project_id = ? AND user_id = ? ORDER BY created_at ASC").all(targetProjectId, req.session.userId);
      return res.json(data);
    }
  });

  app.post("/api/notes", requireAuth, (req, res) => {
    const { id, title, content, project_id, doc_type = 'thesis_draft', progress_id } = req.body;
    let targetProjectId: any = project_id;
    if (!targetProjectId) {
      const latestProject = db.prepare("SELECT id FROM projects WHERE user_id = ? ORDER BY created_at DESC LIMIT 1").get(req.session.userId) as { id: number } | undefined;
      targetProjectId = latestProject?.id;
    }
    
    if (!targetProjectId) return res.status(400).json({ error: "未找到相关项目" });

    if (id) {
      if (content !== undefined) {
        db.prepare("UPDATE notes SET content = ? WHERE id = ? AND user_id = ?").run(content, id, req.session.userId);
      }
      if (title !== undefined) {
        db.prepare("UPDATE notes SET title = ? WHERE id = ? AND user_id = ?").run(title, id, req.session.userId);
      }
      res.json({ success: true });
    } else {
      const result = db.prepare("INSERT INTO notes (user_id, project_id, title, doc_type, content) VALUES (?, ?, ?, ?, ?)").run(req.session.userId, targetProjectId, title || '未命名文档', doc_type, content || '');
      const noteId = Number(result.lastInsertRowid);
      
      if (progress_id) {
        db.prepare("INSERT INTO note_progress (note_id, progress_id) VALUES (?, ?)").run(noteId, progress_id);
      }
      
      res.json({ id: noteId, title: title || '未命名文档', doc_type, content: content || '' });
    }
  });

  app.delete("/api/notes/:id", requireAuth, (req, res) => {
    const { id } = req.params;
    
    db.prepare("DELETE FROM note_progress WHERE note_id = ?").run(id);
    db.prepare("DELETE FROM chat_messages WHERE note_id = ? AND user_id = ?").run(id, req.session.userId);
    db.prepare("DELETE FROM notes WHERE id = ? AND user_id = ?").run(id, req.session.userId);
    
    res.json({ success: true });
  });

  app.post("/api/notes/import", requireAuth, (req, res) => {
    res.status(400).json({ error: "请使用 multipart/form-data 上传文件" });
  });

  app.post("/api/notes/upload", requireAuth, upload.single('file'), async (req, res) => {
    console.log("=== 开始处理文档上传 ===");
    
    try {
      console.log("收到文档上传请求:", {
        file: req.file ? { 
          fieldname: req.file.fieldname,
          originalname: req.file.originalname,
          size: req.file.size,
          mimetype: req.file.mimetype,
          path: req.file.path
        } : null,
        body: req.body,
        userId: req.session.userId
      });

      const file = req.file;
      const { project_id, title, progress_id } = req.body;
      
      if (!file) {
        console.error("未找到上传文件");
        return res.status(400).json({ error: "未找到上传文件" });
      }

      let targetProjectId: any = project_id;
      if (!targetProjectId) {
        const latestProject = db.prepare("SELECT id FROM projects WHERE user_id = ? ORDER BY created_at DESC LIMIT 1").get(req.session.userId) as { id: number } | undefined;
        targetProjectId = latestProject?.id;
      }

      if (!targetProjectId) {
        console.error("未找到相关项目");
        try { fs.unlinkSync(file.path); } catch (e) { console.error("删除文件失败:", e); }
        return res.status(400).json({ error: "未找到相关项目" });
      }

      let content = '';
      const originalName = Buffer.from(file.originalname, 'latin1').toString('utf8');
      const ext = path.extname(originalName).toLowerCase();
      
      console.log("处理文件:", { originalName, ext, path: file.path });

      try {
        if (ext === '.docx') {
          console.log("使用 mammoth 提取文本...");
          const mammothResult = await mammoth.extractRawText({ path: file.path });
          content = mammothResult.value;
          console.log("提取文本完成，长度:", content.length);
        } else if (ext === '.doc') {
          console.error("不支持旧版 .doc 格式，请转换为 .docx 格式");
          try { fs.unlinkSync(file.path); } catch (e) { console.error("删除文件失败:", e); }
          return res.status(400).json({ error: "不支持旧版 .doc 格式，请将文档另存为 .docx 格式后重新上传" });
        } else if (ext === '.txt' || ext === '.md') {
          content = fs.readFileSync(file.path, 'utf-8');
          console.log("读取文本文件完成，长度:", content.length);
        } else {
          console.error("不支持的文件格式:", ext);
          try { fs.unlinkSync(file.path); } catch (e) { console.error("删除文件失败:", e); }
          return res.status(400).json({ error: "不支持的文件格式，请上传 .docx, .txt 或 .md 文件" });
        }
      } catch (extractError: any) {
        console.error("提取文本失败:", extractError);
        try { fs.unlinkSync(file.path); } catch (e) { console.error("删除文件失败:", e); }
        return res.status(500).json({ error: "提取文档内容失败: " + extractError.message });
      }

      try {
        fs.unlinkSync(file.path);
        console.log("临时文件已删除");
      } catch (e) {
        console.error("删除临时文件失败:", e);
      }

      const docTitle = title || originalName.replace(/\.[^/.]+$/, '');
      const docType = 'thesis_draft';
      
      console.log("插入数据库:", { 
        userId: req.session.userId, 
        targetProjectId, 
        docTitle, 
        docType, 
        contentLength: content.length,
        progress_id 
      });

      try {
        const result = db.prepare(
          "INSERT INTO notes (user_id, project_id, title, doc_type, content) VALUES (?, ?, ?, ?, ?)"
        ).run(req.session.userId, targetProjectId, docTitle, docType, content);
        
        const noteId = Number(result.lastInsertRowid);
        console.log("文档已创建，ID:", noteId);
        
        if (progress_id) {
          console.log("关联到阶段:", progress_id);
          try {
            db.prepare("INSERT INTO note_progress (note_id, progress_id) VALUES (?, ?)").run(noteId, progress_id);
            console.log("阶段关联成功");
          } catch (linkError: any) {
            console.error("关联阶段失败:", linkError);
          }
        }
        
        console.log("=== 导入成功 ===");
        res.json({ id: noteId, title: docTitle, doc_type: docType, content });
      } catch (dbError: any) {
        console.error("数据库操作失败:", dbError);
        res.status(500).json({ error: "数据库操作失败: " + dbError.message });
      }
    } catch (error: any) {
      console.error("导入文档失败:", error);
      res.status(500).json({ error: "导入文档失败: " + error.message });
    }
  });

  app.get("/api/notes/by-progress/:progressId", requireAuth, (req, res) => {
    const { progressId } = req.params;
    
    const notes = db.prepare(`
      SELECT n.id, n.title, n.doc_type, n.created_at, n.project_id, n.content
      FROM notes n
      JOIN note_progress np ON n.id = np.note_id
      WHERE np.progress_id = ? AND n.user_id = ?
      ORDER BY n.created_at DESC
    `).all(progressId, req.session.userId);
    
    res.json(notes);
  });

  app.get("/api/progress/:progressId/stats", requireAuth, (req, res) => {
    const { progressId } = req.params;
    
    const stats = db.prepare(`
      SELECT 
        COUNT(n.id) as docCount,
        COALESCE(SUM(LENGTH(n.content)), 0) as totalChars
      FROM notes n
      JOIN note_progress np ON n.id = np.note_id
      WHERE np.progress_id = ? AND n.user_id = ?
    `).get(progressId, req.session.userId) as { docCount: number; totalChars: number };
    
    res.json(stats);
  });

  app.get("/api/projects/:projectId/progress-with-stats", requireAuth, (req, res) => {
    const { projectId } = req.params;
    
    const progress = db.prepare(`
      SELECT p.*, 
        (SELECT COUNT(*) FROM note_progress np WHERE np.progress_id = p.id) as doc_count,
        (SELECT COALESCE(SUM(LENGTH(n.content)), 0) 
         FROM notes n 
         JOIN note_progress np ON n.id = np.note_id 
         WHERE np.progress_id = p.id AND n.user_id = ?) as total_chars
      FROM progress p
      WHERE p.project_id = ? AND p.user_id = ?
      ORDER BY p.start_date ASC
    `).all(req.session.userId, projectId, req.session.userId);
    
    res.json(progress);
  });

  app.get("/api/chat", requireAuth, (req, res) => {
    try {
      const { note_id, project_id } = req.query;
      let targetProjectId: any = project_id;
      if (!targetProjectId) {
        const latestProject = db.prepare("SELECT id FROM projects WHERE user_id = ? ORDER BY created_at DESC LIMIT 1").get(req.session.userId) as { id: number } | undefined;
        targetProjectId = latestProject?.id;
      }
      if (!targetProjectId) return res.json([]);
      
      // 按项目ID加载聊天记录（每个项目独立的聊天历史）
      const data = db.prepare("SELECT role, text, reasoning FROM chat_messages WHERE project_id = ? AND user_id = ? ORDER BY created_at ASC").all(targetProjectId, req.session.userId);
      res.json(data);
    } catch (error: any) {
      console.error("加载聊天记录失败:", error);
      res.status(500).json({ error: error.message });
    }
  });

  app.post("/api/chat", requireAuth, (req, res) => {
    try {
      const { role, text, reasoning, note_id, doc_type, project_id } = req.body;
      let targetProjectId: any = project_id;
      if (!targetProjectId) {
        const latestProject = db.prepare("SELECT id FROM projects WHERE user_id = ? ORDER BY created_at DESC LIMIT 1").get(req.session.userId) as { id: number } | undefined;
        targetProjectId = latestProject?.id;
      }
      if (!targetProjectId) return res.status(400).json({ error: "缺少项目 ID" });
      
      // 保存聊天记录到项目（note_id 可选，用于关联当前文档）
      db.prepare("INSERT INTO chat_messages (user_id, project_id, note_id, doc_type, role, text, reasoning) VALUES (?, ?, ?, ?, ?, ?, ?)").run(req.session.userId, targetProjectId, note_id || null, doc_type || 'thesis_draft', role, text, reasoning || null);
      res.json({ success: true });
    } catch (error: any) {
      console.error("保存聊天记录失败:", error);
      res.status(500).json({ error: error.message });
    }
  });

  app.get("/api/calendar-events", requireAuth, (req, res) => {
    const { project_id } = req.query;
    let query = "SELECT id, title, description, event_date as date, event_type as type, source_text as sourceText, project_id FROM calendar_events WHERE user_id = ?";
    let params = [req.session.userId];

    if (project_id) {
      query += " AND project_id = ?";
      params.push(project_id as string);
    }

    query += " ORDER BY event_date ASC";
    const data = db.prepare(query).all(...params);
    res.json(data);
  });

  app.post("/api/calendar-events", requireAuth, (req, res) => {
    const { title, description, date, type, sourceText, project_id } = req.body;
    let targetProjectId = project_id;
    if (!targetProjectId) {
      const latestProject = db.prepare("SELECT id FROM projects WHERE user_id = ? ORDER BY created_at DESC LIMIT 1").get(req.session.userId) as { id: number } | undefined;
      targetProjectId = latestProject?.id;
    }
    const result = db.prepare("INSERT INTO calendar_events (user_id, project_id, title, description, event_date, event_type, source_text) VALUES (?, ?, ?, ?, ?, ?, ?)").run(req.session.userId, targetProjectId, title, description, date, type, sourceText);
    res.json({ id: Number(result.lastInsertRowid) });
  });

  app.delete("/api/calendar-events/:id", requireAuth, (req, res) => {
    const { id } = req.params;
    db.prepare("DELETE FROM calendar_events WHERE id = ? AND user_id = ?").run(id, req.session.userId);
    res.json({ success: true });
  });

  // --- AI 相关接口 ---

  /**
   * 获取模型列表
   */
  app.post("/api/ai/models", async (req, res) => {
    const { settings } = req.body;

    if (!settings || !settings.apiSource) {
      return res.status(400).json({ error: "缺少 apiSource 参数" });
    }

    try {
      const models = chatService.getModels(settings.apiSource);
      res.json({ models });
    } catch (error: any) {
      console.error("获取模型列表失败:", error);
      res.status(500).json({ error: error.message || "获取模型列表失败" });
    }
  });

  /**
   * 测试 API 连接
   */
  app.post("/api/ai/test-connection", async (req, res) => {
    const { settings } = req.body;

    if (!settings) {
      return res.status(400).json({ error: "缺少必要参数" });
    }

    const result = await chatService.testConnection({
      apiSource: settings.apiSource,
      apiKey: settings.apiKey,
      baseUrl: settings.baseUrl,
      model: settings.model,
    });

    if (result.success) {
      res.json({ success: true, message: result.message });
    } else {
      res.status(500).json({ error: result.message });
    }
  });

  /**
   * AI 聊天补全接口
   * 支持多 API 源：DeepSeek、Gemini、OpenAI、OpenRouter、Custom
   */
  app.post("/api/chat/completions", requireAuth, async (req, res) => {
    const requestId = randomUUID();
    res.setHeader('x-request-id', requestId);

    const {
      messages,
      apiSource,
      apiKey,
      baseUrl,
      model,
      temperature,
      max_tokens,
      top_p,
      presence_penalty,
      frequency_penalty,
      stream,
      includeReasoning,
      // 角色设定相关
      systemInstruction,
      characterName,
      userName,
      docType,
    } = req.body;

    if (!messages || !Array.isArray(messages)) {
      return res.status(400).json({ error: "messages 参数缺失或格式错误", requestId });
    }

    if (!apiKey) {
      return res.status(400).json({ error: "未配置 API Key", requestId });
    }

    try {
      // 构建系统提示词
      const systemPrompt = buildSystemPrompt(
        systemInstruction,
        characterName,
        userName,
        docType
      );

      // 构建完整消息列表
      const fullMessages: Message[] = [
        { role: 'system', content: systemPrompt },
        ...messages
      ];

      if (stream) {
        // 流式响应
        res.setHeader('Content-Type', 'text/event-stream');
        res.setHeader('Cache-Control', 'no-cache');
        res.setHeader('Connection', 'keep-alive');

        let clientClosed = false;
        req.on('close', () => {
          clientClosed = true;
        });

        try {
          const result = await chatService.chat({
            apiSource,
            apiKey,
            baseUrl,
            model,
            messages: fullMessages,
            temperature,
            max_tokens,
            top_p,
            presence_penalty,
            frequency_penalty,
            stream: true,
            includeReasoning,
          }, (chunk, reasoning) => {
            if (clientClosed) return;
            
            // 发送 SSE 格式数据
            const data: any = { choices: [{ delta: { content: chunk } }] };
            if (reasoning && includeReasoning) {
              data.choices[0].delta.reasoning_content = reasoning;
            }
            res.write(`data: ${JSON.stringify(data)}\n\n`);
          });

          if (!clientClosed) {
            // 发送结束标记
            res.write(`data: [DONE]\n\n`);
            res.end();
          }
        } catch (error: any) {
          if (!clientClosed) {
            res.write(`data: ${JSON.stringify({ error: error.message, requestId })}\n\n`);
            res.end();
          }
        }
      } else {
        // 非流式响应
        const result = await chatService.chat({
          apiSource,
          apiKey,
          baseUrl,
          model,
          messages: fullMessages,
          temperature,
          max_tokens,
          top_p,
          presence_penalty,
          frequency_penalty,
          stream: false,
          includeReasoning,
        });

        res.json({
          choices: [{
            message: {
              role: 'assistant',
              content: result.content,
              reasoning_content: result.reasoning,
            },
            finish_reason: 'stop',
          }],
          usage: result.usage,
          requestId,
        });
      }
    } catch (error: any) {
      console.error("Chat API Error:", error);
      res.status(500).json({ 
        error: error.message || "聊天生成失败", 
        requestId 
      });
    }
  });

  // --- 静态资源与开发环境配置 ---
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.join(__dirname, "dist")));
    app.get("*", (req, res) => {
      res.sendFile(path.join(__dirname, "dist", "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`服务器已启动，访问地址: http://localhost:${PORT}`);
    console.log(`支持的 API 源: ${Object.values(API_SOURCES).join(', ')}`);
  });
}

startServer();
