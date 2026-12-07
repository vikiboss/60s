# 使用更小的基础镜像和多阶段构建来减少最终镜像的大小
FROM node:lts-alpine AS builder

# 设置工作目录，避免之后的 RUN 命令中需要不断地 mkdir 和 cd
WORKDIR /app

# 设置 node 环境变量为生产环境，不会安装 devDependencies
ENV NODE_ENV=production

# 复制项目依赖文件，这里优化了复制步骤，可以利用 Docker 缓存
# 注意：锁定文件必须存在，否则 --frozen-lockfile 会直接失败
COPY package.json pnpm-lock.yaml ./

# Node.js 25+ 不再内置 corepack，这里直接安装 pnpm 并锁定版本
RUN PNPM_VERSION=$(node -p "require('./package.json').packageManager.split('@')[1].split('+')[0]") \
    && echo "Installing pnpm@${PNPM_VERSION}" \
    && npm install -g "pnpm@${PNPM_VERSION}" \
    && pnpm install --prod --frozen-lockfile

# 复制项目代码到工作目录
COPY . .

# 运行阶段
FROM node:lts-alpine AS runner

# 维护信息
LABEL maintainer="Viki <hi@viki.moe> (https://github.com/vikiboss)"
LABEL description="⏰ 60s API，每天 60 秒读懂世界｜一系列 高质量、开源、可靠 的开放 API 集合"

# 设置工作目录
WORKDIR /app

# 设置 node 环境变量为生产环境，更高效地运行应用，设置时区为上海
ENV NODE_ENV=production TZ=Asia/Shanghai

# 创建一个运行用户，避免以 root 用户运行
RUN addgroup -S nodejs && adduser -S nodejs -G nodejs

# 从构建阶段复制整个 app 目录，并交给非 root 用户，避免权限问题
COPY --from=builder --chown=nodejs:nodejs /app .

# 切换到非 root 用户
USER nodejs

# 指定暴露端口
EXPOSE 4399

# 运行应用
CMD ["node", "node.ts"]
