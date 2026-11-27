import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // El panel no se puede incrustar en otra web (clickjacking) ni filtra direcciones al salir de él.
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
    ];
  },
  // Servicios y horarios se mudaron de Ajustes a la Base de conocimiento.
  async redirects() {
    return [
      { source: "/settings/servicios", destination: "/conocimiento/servicios", permanent: false },
      { source: "/settings/horario", destination: "/conocimiento/horario", permanent: false },
    ];
  },
  experimental: {
    // Adjuntos de la bandeja (máximo 4 MB; Vercel corta en 4,5 MB).
    serverActions: { bodySizeLimit: "4.5mb" },
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
