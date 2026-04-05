# Stage 1: Build React App
FROM node:20-alpine as build
WORKDIR /app

# Install dependencies
COPY package*.json ./
RUN npm install

# Build the app natively
COPY . .
RUN npm run build

# Stage 2: Serve using NGINX
FROM nginx:stable-alpine

# Copy built assets
COPY --from=build /app/dist /usr/share/nginx/html

# Overwrite default nginx config with our auto-proxy config
COPY nginx.conf /etc/nginx/conf.d/default.conf

# Expose HTTP port
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
