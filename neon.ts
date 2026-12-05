import { defineConfig } from "@neon/config/v1";

export default defineConfig({
  // Declare your Neon services here
  auth: false,
  // Branch policy: per-branch tuning
  branch: (branch) => {
    if (branch.isDefault) {
      // Default branch: no overrides, uses project defaults
      return {};
    }
    if (!branch.exists) {
      // New non-default branches: auto-expire
      // Run `neon checkout <name>` to create a new branch with these settings
      return { ttl: "7d" };
    }
    // Existing branch: no changes
    return {};
  },
  functions: {
    takrico: {
      name: 'TaKRico API',
      source: './takrico-backend/src/neon-function.ts',
      externalPackages: ['sharp'],
      env: {
        ADMIN_ORIGIN: 'https://takrico.pages.dev',
        NODE_ENV: 'production',
        JWT_SECRET: { value: process.env.JWT_SECRET, required: true },
        TAKRICO_PROXY_KEY: { value: process.env.TAKRICO_PROXY_KEY, required: true },
      },
    },
  },
});
