FROM node:22-alpine AS web
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
ARG EXPO_PUBLIC_ALLOWED_DOMAIN=hbplus.fit
ENV EXPO_PUBLIC_ALLOWED_DOMAIN=$EXPO_PUBLIC_ALLOWED_DOMAIN
RUN npm run build

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000
COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --chown=node:node server ./server
COPY --chown=node:node src/lib/package.json src/lib/domainValidator.js src/lib/emailMasker.js src/lib/rateLimitLogic.js ./src/lib/
COPY --from=web --chown=node:node /app/dist ./dist
USER node
EXPOSE 3000
CMD ["node", "server/index.js"]
