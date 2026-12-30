import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: [
    "@electric-sql/pglite",
    "@node-rs/argon2",
    "pg",
    "exceljs",
    "pdf-lib",
    "@pdf-lib/fontkit",
    "nodemailer",
  ],
  transpilePackages: ["three", "@react-three/fiber", "@react-three/drei"],
  outputFileTracingIncludes: {
    "/api/**": ["./db/migrations/**/*", "./public/fonts/**/*"],
  },
  images: {
    unoptimized: true,
  },
  async headers() {
    return [
      {
        source: "/sw.js",
        headers: [
          {
            key: "Cache-Control",
            value: "no-store, no-cache, must-revalidate, proxy-revalidate",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
