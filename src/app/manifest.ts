import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Finora — Pengelola Keuangan Pribadi",
    short_name: "Finora",
    description: "Kelola keuangan pribadi dengan lebih tenang.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#090d12",
    theme_color: "#090d12",
    icons: [
      { src: "/icon-192", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon", sizes: "512x512", type: "image/png", purpose: "maskable" },
      { src: "/apple-icon", sizes: "180x180", type: "image/png", purpose: "any" },
    ],
  };
}
