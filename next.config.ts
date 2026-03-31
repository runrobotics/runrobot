import type { NextConfig } from "next";

const vendorBaseUrl = (process.env.RUNROBOT_VENDOR_BASE_URL ?? "https://runrobot.sh").replace(/\/+$/, "");

const nextConfig: NextConfig = {
  async rewrites() {
    return [
      {
        source: "/vendor/:path*",
        destination: `${vendorBaseUrl}/vendor/:path*`,
      },
    ];
  },
};

export default nextConfig;
