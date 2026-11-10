# ==============================================================================
# shft Video Stitching Worker Dockerfile
# Optimized multi-stage build with FFmpeg for Render, Railway, Fly.io & local Docker
# ==============================================================================

# Build Stage
FROM node:22-alpine AS builder

WORKDIR /app

COPY package*.json tsconfig.json ./
RUN npm ci

COPY src/ ./src/
COPY assets/ ./assets/

RUN npm run build

# Production Stage
FROM node:22-alpine

# Install FFmpeg and FFprobe
RUN apk add --no-cache ffmpeg

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=8080

COPY package*.json ./
RUN npm ci --omit=dev

COPY --from=builder /app/dist ./dist
COPY --from=builder /app/assets ./assets

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
  CMD wget --no-verbose --tries=1 --spider http://localhost:8080/health || exit 1

CMD ["node", "dist/index.js"]

