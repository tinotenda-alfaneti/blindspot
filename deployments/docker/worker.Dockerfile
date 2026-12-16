FROM public.ecr.aws/docker/library/node:26-slim AS build
WORKDIR /app
COPY . .
RUN npm ci --ignore-scripts && npm run build -w @blindspot/worker && npm prune --omit=dev --ignore-scripts

# Official Stockfish release binary (GPL-3.0). Source: https://github.com/official-stockfish/Stockfish/tree/${SF_TAG}
FROM public.ecr.aws/docker/library/debian:bookworm-slim AS stockfish
ARG SF_TAG=sf_19
ARG TARGETARCH
ADD https://github.com/official-stockfish/Stockfish/releases/download/${SF_TAG}/stockfish-linux-x86-64-universal.tar.gz /tmp/sf-amd64.tar.gz
ADD https://github.com/official-stockfish/Stockfish/releases/download/${SF_TAG}/stockfish-linux-arm64-universal.tar.gz /tmp/sf-arm64.tar.gz
RUN mkdir /tmp/sf && tar -xzf /tmp/sf-${TARGETARCH:-amd64}.tar.gz -C /tmp/sf \
  && find /tmp/sf -type f -name 'stockfish-linux-*' -exec install -m 0755 {} /usr/local/bin/stockfish \; \
  && /usr/local/bin/stockfish quit

FROM public.ecr.aws/docker/library/node:26-slim AS runtime
ENV NODE_ENV=production STOCKFISH_PATH=/usr/local/bin/stockfish
WORKDIR /app
COPY --from=stockfish /usr/local/bin/stockfish /usr/local/bin/stockfish
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/services/worker/dist ./dist
USER node
CMD ["node", "dist/main.js"]
