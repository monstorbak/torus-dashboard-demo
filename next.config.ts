import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Static export for offline presentation (no server needed)
  output: 'export',
  // Disable image optimization (not needed for static offline use)
  images: { unoptimized: true },
  // Transpile Three.js
  transpilePackages: ['three'],
};

export default nextConfig;
