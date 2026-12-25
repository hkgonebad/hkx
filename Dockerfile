FROM oven/bun:1.4.2 AS bun
FROM node:26.15.1-bookworm-slim AS build
WORKDIR /source
COPY --from=bun /usr/local/bin/bun /usr/local/bin/bun
COPY package.json bun.lock ./
COPY patches/ ./patches/
RUN bun install --frozen-lockfile
COPY . .
ARG APP_ENV=production
ARG NEXT_PUBLIC_APP_DOMAIN
ARG NEXT_PUBLIC_MEDIA_URL
ARG NEXT_PUBLIC_GA_ID=
RUN test -n "$NEXT_PUBLIC_APP_DOMAIN" && test -n "$NEXT_PUBLIC_MEDIA_URL" && \
    (test "$APP_ENV" = production || (test "$APP_ENV" = staging && test "$NEXT_PUBLIC_MEDIA_URL" = "$NEXT_PUBLIC_APP_DOMAIN"))
ENV APP_ENV=$APP_ENV NEXT_PUBLIC_APP_DOMAIN=$NEXT_PUBLIC_APP_DOMAIN NEXT_PUBLIC_MEDIA_URL=$NEXT_PUBLIC_MEDIA_URL NEXT_PUBLIC_GA_ID=$NEXT_PUBLIC_GA_ID NEXT_DOCKER_BUILD=true NEXT_TELEMETRY_DISABLED=1
RUN NEXT_BUILD_NO_DATABASE=true node node_modules/next/dist/bin/next build --webpack
RUN mkdir /bundle && cp -a .next/standalone/. /bundle && cp -a .next/static /bundle/.next/static && cp -a public /bundle/public

FROM scratch AS bundle
COPY --from=build /bundle /

FROM node:26.15.1-bookworm-slim AS production
ARG APP_ENV=production
ARG NEXT_PUBLIC_APP_DOMAIN
ARG NEXT_PUBLIC_MEDIA_URL
RUN test "$APP_ENV" = production
ENV NODE_ENV=production APP_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000 \
    APP_DOMAIN=$NEXT_PUBLIC_APP_DOMAIN NEXT_PUBLIC_MEDIA_URL=$NEXT_PUBLIC_MEDIA_URL
WORKDIR /app
COPY --from=build --chown=node:node /bundle/ ./
USER node
EXPOSE 3000
CMD ["node", "server.js"]
