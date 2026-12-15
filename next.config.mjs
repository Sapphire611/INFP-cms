/** @type {import('next').NextConfig} */
const nextConfig = {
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
