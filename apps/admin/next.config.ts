import type { NextConfig } from "next";
import { securityHeaders } from "../../config/security-headers";

const nextConfig: NextConfig = {
  transpilePackages: ["@schedule/agenda"],
  async headers() {
    return securityHeaders({ turnstile: true });
  },
};

export default nextConfig;
