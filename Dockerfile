# CRM Opensource — imagen para Docker, Coolify o cualquier VPS.
# Al arrancar aplica las migraciones y llama al cron cada minuto (scripts/serve.ts).
#
#   docker build -t crm-opensource .
#   docker run -p 3000:3000 --env-file .env crm-opensource

FROM node:22-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM node:22-bookworm-slim AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# El build no necesita la base: todas las páginas se generan al pedirlas.
RUN npm run build

FROM node:22-bookworm-slim AS run
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000
# Se conservan las dependencias de desarrollo: `tsx` ejecuta las migraciones y el servidor.
COPY --from=build --chown=node:node /app ./
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["npm", "run", "serve"]
