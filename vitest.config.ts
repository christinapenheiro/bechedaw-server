import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    env: {
      NODE_ENV: "test",
      MONGODB_URI: "mongodb://127.0.0.1:27017/bechedaw-test",
      MONGODB_DB_NAME: "bechedaw-test",
      BETTER_AUTH_SECRET: "test-secret-at-least-32-characters-long",
      BACKEND_URL: "http://localhost:5000",
      FRONTEND_URL: "http://localhost:3000",
    },
  },
});
