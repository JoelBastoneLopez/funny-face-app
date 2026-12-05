/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'export',
  basePath: '/holiday-face-studio', // <-- poné acá el nombre exacto del nuevo repo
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