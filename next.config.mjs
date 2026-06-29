/** @type {import('next').NextConfig} */
const isTauriBuild = process.env.TAURI_BUILD === '1'

const nextConfig = {
  output: isTauriBuild ? 'export' : 'standalone',
  distDir: isTauriBuild ? 'out' : '.next',
  images: {
    unoptimized: true,
    remotePatterns: [],
  },
  trailingSlash: true,
}

export default nextConfig
