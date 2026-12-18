FROM node:20-alpine
WORKDIR /app
COPY package.json ./
COPY public ./public
COPY server ./server
ENV PORT=8080
EXPOSE 8080
CMD ["node", "server/server.js"]
