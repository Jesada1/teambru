/** @type {import('next').NextConfig} */
const nextConfig = {
  // Enables a minimal standalone server for fast Docker startup
  output: "standalone",
  reactStrictMode: true,
  // Offline / air-gapped friendly: do not phone home
  poweredByHeader: false,
  experimental: {
    // Keep build self-contained; solver runs in-process on the client
  },
  webpack: (config, { isServer }) => {
    // Web Worker (solve.worker) needs `self` as global on the client
    if (!isServer) {
      config.output = config.output ?? {};
      config.output.globalObject = "self";
    }
    return config;
  },
};

export default nextConfig;
