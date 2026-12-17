FROM node:24-bookworm-slim

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund \
    && npm cache clean --force \
    && mkdir -p /app/data \
    && chown node:node /app/data
COPY src ./src

ENV NODE_ENV=production ARCI_HOST=0.0.0.0 PORT=4000
USER node
EXPOSE 4000
CMD ["node", "src/server.js"]
