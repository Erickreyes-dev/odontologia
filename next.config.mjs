/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: {
    // Los comprobantes de transferencia pesan hasta 5 MB y viajan con el resto de los datos del pago.
    serverActions: { bodySizeLimit: "6mb" },
    // Un poco más que MAXIMO_ARCHIVO (lib/archivos.ts). Next corta en silencio lo que pase de aquí; por defecto, 10 MB.
    middlewareClientMaxBodySize: "26mb",
  },
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "images.unsplash.com" },
    ],
  },
  // Crear y editar ahora se hacen dentro de cada lista: las direcciones antiguas siguen funcionando.
  async redirects() {
    return ["servicios", "promociones", "inventario", "seguros"].flatMap((modulo) => [
      { source: `/${modulo}/create`, destination: `/${modulo}?nuevo=1`, permanent: false },
      { source: `/${modulo}/:id/edit`, destination: `/${modulo}?editar=:id`, permanent: false },
    ]);
  },
  outputFileTracingIncludes: {
    "/**/*": ["lib/generated/prisma/**", "node_modules/.prisma/**"],
  },
};

export default nextConfig;
