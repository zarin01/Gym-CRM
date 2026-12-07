import type { MetadataRoute } from "next";

// Installable member app. A gym's own name and colours will come from tenant settings.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "3 Lions Muay Thai",
    short_name: "3 Lions",
    start_url: "/app",
    scope: "/app",
    display: "standalone",
    background_color: "#09090b",
    theme_color: "#b91c1c",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" }],
  };
}
