FROM node:22-slim

RUN apt-get update \
  && apt-get install -y --no-install-recommends chromium fonts-roboto fonts-noto-color-emoji ca-certificates \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY . .
ENV YT_COMMENT_SHOT_CHROMIUM=/usr/bin/chromium

ENTRYPOINT ["node", "cli.js"]
CMD ["--help"]
