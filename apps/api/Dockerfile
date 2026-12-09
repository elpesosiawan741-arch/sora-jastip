# Build from the repository root:  docker build -f apps/api/Dockerfile -t sora-api .
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY packages/client/package.json packages/client/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY apps/admin/package.json apps/admin/
RUN npm ci --workspace @sora/api --include-workspace-root=false
COPY tsconfig.base.json ./
COPY packages/shared packages/shared
COPY apps/api apps/api
RUN npm run build -w @sora/api

FROM node:22-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /app/apps/api/package.json ./
RUN npm install --omit=dev --no-package-lock --ignore-scripts \
      $(node -e "const d=require('./package.json').dependencies;delete d['@sora/shared'];console.log(Object.entries(d).map(([k,v])=>k+'@'+v).join(' '))") \
 && npm cache clean --force
COPY --from=build /app/apps/api/dist ./dist
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s CMD wget -qO- http://127.0.0.1:3000/api/v1/health || exit 1
CMD ["node", "dist/server.js"]
