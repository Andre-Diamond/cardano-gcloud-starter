# ---- Stage 1: builder ----
FROM node:20-slim AS builder

WORKDIR /app

COPY prisma ./prisma
COPY package*.json ./
RUN npm ci

COPY tsconfig.json ./
COPY src ./src
RUN npm run build

# ---- Stage 2: runner ----
FROM node:20-slim AS runner

WORKDIR /app

COPY --from=builder /app/.build  ./.build
COPY --from=builder /app/package*.json ./
COPY prisma ./prisma

RUN npm ci --omit=dev && npx prisma generate

EXPOSE 3000

CMD ["node", ".build/index.js"]
