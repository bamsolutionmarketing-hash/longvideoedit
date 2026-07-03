/** @type {import('next').NextConfig} */
const nextConfig = {
  // Remotion packages must stay external in server components/routes
  serverExternalPackages: ['@remotion/bundler', '@remotion/renderer'],
};

export default nextConfig;
