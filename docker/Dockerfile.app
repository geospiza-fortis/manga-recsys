FROM node:24-slim AS build
WORKDIR /app
COPY ./app/package*.json ./app/.npmrc ./
RUN npm ci
COPY ./app ./

# NOTE: this should point the static files
ARG VITE_STATIC_HOST=https://nginx:4000
ENV VITE_STATIC_HOST=${VITE_STATIC_HOST}
ARG VITE_CACHE_BUCKET=manga-recs-cache
ENV VITE_CACHE_BUCKET=${VITE_CACHE_BUCKET}
RUN npm run build

# adapter-node bundles devDependencies into the server, so only packages listed
# under dependencies are needed at runtime
FROM build AS prod-deps
RUN npm prune --omit=dev

# no shell or npm; the entrypoint is node
FROM gcr.io/distroless/nodejs24-debian12:nonroot
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=8000
COPY --from=build /app/package.json ./
COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=build /app/build ./build
CMD ["build/index.js"]
