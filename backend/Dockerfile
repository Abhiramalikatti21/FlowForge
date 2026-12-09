FROM node:22-alpine

WORKDIR /app

COPY package.json tsconfig.base.json ./
COPY shared/package.json ./shared/package.json
COPY backend/package.json ./backend/package.json
COPY frontend/package.json ./frontend/package.json

RUN npm install --workspaces --include-workspace-root

COPY shared ./shared
COPY backend ./backend

RUN npm run build --workspace=shared && npm run build --workspace=backend

EXPOSE 3001

CMD ["node", "backend/dist/index.js"]
