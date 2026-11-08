import type { MetadataRoute } from "next";

/** Installs as an app, with its own icon, opening without the browser around it. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Agenda · Admin",
    short_name: "Agenda Admin",
    description: "Keep the agenda up to date.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#3c3a8c",
    theme_color: "#1e1e1e",
    icons: [
      {
        src: "/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
