/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'export',
  basePath: '/nombre-de-tu-repo',
  images: {
    unoptimized: true,
  },
  turbopack: {},
  webpack: (config) => {
    config.externals = [...(config.externals || []), { canvas: 'canvas' }];
    return config;
  },
};

export default nextConfig;