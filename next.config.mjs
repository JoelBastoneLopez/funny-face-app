/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'export',
  basePath: '/funny-face-app',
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