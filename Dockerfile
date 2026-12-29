# Lumen: one small Node process and one data folder. No build step.
# NOT build-tested on the machine it was written on (no Docker there): build it once and open /healthz before relying on it.
FROM node:22-slim
ENV NODE_ENV=production PORT=3000 LUMEN_DATA_DIR=/data
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY server ./server
COPY docs/exam-practice/*.csv ./docs/exam-practice/
COPY public ./public
COPY scripts ./scripts
RUN mkdir -p /data && chown -R node:node /data /app
USER node
VOLUME /data
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/healthz').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "server/index.js"]
