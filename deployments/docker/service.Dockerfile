# Builds a Node service from the monorepo. Usage: --build-arg SERVICE=api|worker
FROM node:26-slim AS build
ARG SERVICE
WORKDIR /app
COPY . .
RUN npm ci --ignore-scripts && npm run build -w @chesslab/${SERVICE} && npm prune --omit=dev --ignore-scripts

FROM node:26-slim AS runtime
ARG SERVICE
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/services/${SERVICE}/dist ./dist
COPY --from=build /app/content ./content
USER node
CMD ["node", "dist/main.js"]
