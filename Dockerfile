FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY packages ./packages
RUN npm run build

FROM node:24-alpine
WORKDIR /app
COPY package.json ./
COPY packages/engine/src ./packages/engine/src
COPY packages/server/src ./packages/server/src
COPY --from=build /app/packages/web/dist ./packages/web/dist
RUN mkdir data && chown node:node data
USER node
EXPOSE 8787
CMD ["node", "packages/server/src/main.ts"]
