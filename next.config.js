/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: false,
  transpilePackages: ["three"],

  // These are optional peer dependencies of RD's cache and queue modules.
  // The code uses `await import(...).catch(() => null)` to fall back
  // gracefully if missing, but Webpack still tries to resolve them at
  // build time. Tell it "don't worry, they're optional".
  webpack: (config, { isServer }) => {
    if (isServer) {
      config.externals = [
        ...(config.externals || []),
        "redis",
        "bullmq",
        "ioredis",
      ];
    }
    return config;
  },
};

module.exports = nextConfig;
