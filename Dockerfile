FROM node:24-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY server.js ./
COPY public ./public
# Optional Flutter web build, served at /app/ (run `npm run build:web` first)
COPY mobile/build/web ./mobile/build/web
ENV PORT=3000
EXPOSE 3000
# Provide DATABASE_URL (and DATABASE_SSL=true for hosted databases) at run time.
CMD ["node", "server.js"]
