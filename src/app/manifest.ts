import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "SURE SAVINGS — Smart Income Buffer",
    short_name: "SURE SAVINGS",
    description:
      "Customer-defined savings goals, dynamic 70% surplus daily targets, isolated emergency reserves, and receivables tracking.",
    start_url: "/",
    display: "standalone",
    background_color: "#f7f7f5",
    theme_color: "#292f21",
    icons: [
      {
        src: "/icon-192.png",
        sizes: "192x192",
        type: "image/png",
      },
      {
        src: "/icon-512.png",
        sizes: "512x512",
        type: "image/png",
      },
      {
        src: "/apple-touch-icon.png",
        sizes: "180x180",
        type: "image/png",
      },
    ],
  };
}
