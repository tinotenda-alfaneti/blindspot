FROM public.ecr.aws/docker/library/node:26-slim AS build
WORKDIR /app
COPY . .
RUN npm ci --ignore-scripts && npm run build -w @blindspot/web

FROM public.ecr.aws/docker/library/nginx:1.29-alpine
COPY deployments/docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/apps/web/dist /usr/share/nginx/html
