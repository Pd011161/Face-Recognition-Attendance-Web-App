# Use official Node.js 20 slim image
FROM node:20-slim

# Set working directory
WORKDIR /app

# Copy configuration and dependency files
COPY package.json package-lock.json ./
COPY tsconfig.json ./
COPY next.config.ts ./
COPY postcss.config.mjs ./

# Install npm dependencies
RUN npm install

# Copy the rest of the source code
COPY . .

# Build Next.js app for production
RUN npm run build

# Expose port 3000 (default Next.js port)
EXPOSE 3000

# Start the application
CMD ["npm", "start"]
