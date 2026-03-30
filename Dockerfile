# 使用 Node.js LTS 镜像作为基础
FROM node:20-slim

# 安装必要的系统依赖（用于 better-sqlite3 编译等）
RUN apt-get update && apt-get install -y \
    python3 \
    make \
    g++ \
    && rm -rf /var/lib/apt/lists/*

# 设置工作目录
WORKDIR /app

# 复制 package.json 和 package-lock.json
COPY package*.json ./

# 安装依赖
RUN npm install

# 复制项目所有文件
COPY . .

# 构建前端项目
RUN npm run build

# 暴露服务器运行端口
EXPOSE 3000

# 环境变量设置
ENV NODE_ENV=production
ENV PORT=3000

# 启动服务器
# 注意：SQLite 数据库 thesis.db 默认会存储在 /app 目录下
# 生产环境建议通过 Docker Volume 将其持久化
CMD ["npm", "run", "dev"]
