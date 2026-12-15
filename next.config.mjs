/** @type {import('next').NextConfig} */
const nextConfig = {
  ...(process.env.PLAYWRIGHT_LOCAL === "1" && { distDir: ".next/playwright" }),
  devIndicators: { position: "bottom-right" },
  compiler: {
    removeConsole: process.env.NODE_ENV === "production",
  },
  async redirects() {
    return [
      {
        source: "/dashboard",
        destination: "/cms/dashboard",
        permanent: false,
      },
    ];
  },
}

export default nextConfig
