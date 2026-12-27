FROM node:24-trixie-slim
WORKDIR /app
COPY package.json pnpm-lock.yaml ./
RUN npx --yes pnpm@10.30.3 install --frozen-lockfile --ignore-scripts
COPY vite.config.ts tsconfig.json ./
USER node
CMD ["node_modules/.bin/vite", "--host", "0.0.0.0"]
