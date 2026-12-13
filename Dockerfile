FROM node:24-alpine

ENV HOST=0.0.0.0 \
    PORT=4177 \
    NODE_ENV=production

WORKDIR /app
COPY package.json ./
COPY server.mjs ./
COPY public ./public
EXPOSE 4177
CMD ["node", "server.mjs"]
