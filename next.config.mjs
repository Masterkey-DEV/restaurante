/** @type {import('next').NextConfig} */
const isTauriBuild = process.env.TAURI_BUILD === '1'

const nextConfig = {
  output: isTauriBuild ? 'export' : 'standalone',
  distDir: isTauriBuild ? 'out' : '.next',
  assetPrefix: isTauriBuild ? '/' : undefined,
  images: {
    unoptimized: true,
    remotePatterns: [],
  },
  trailingSlash: isTauriBuild ? true : false,
}

export default nextConfig
