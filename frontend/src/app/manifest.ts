import type { MetadataRoute } from "next";

// Makes TYG installable ("Add to Home Screen"). On iPhone, push
// notifications only work once the app is installed this way.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "TYG: The Youth of Glory",
    short_name: "TYG",
    description: "The Youth of Glory: read together, grow together.",
    start_url: "/home",
    scope: "/",
    display: "standalone",
    background_color: "#fdf7ec",
    theme_color: "#fdf7ec",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
