FROM node:22-alpine
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/package.json
COPY packages/shared/package.json packages/shared/package.json
COPY apps/web/package.json apps/web/package.json
COPY apps/mobile/package.json apps/mobile/package.json
RUN npm ci
COPY . .
RUN npm run build -w @bunny/shared && npm run db:generate -w @bunny/api && npm run build -w @bunny/api
ENV NODE_ENV=production
EXPOSE 4000
CMD ["npm", "run", "start", "-w", "@bunny/api"]
