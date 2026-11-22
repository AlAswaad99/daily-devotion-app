/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,  // The domain package ships TypeScript source; Next compiles it with the app.
  transpilePackages: ['@abide/domain', '@abide/content'],
  // The pages were renamed for the people who use them; old bookmarks keep working.
  async redirects() {
    return [
      { source: '/analytics', destination: '/insights', permanent: false },
      { source: '/notifications', destination: '/announcements', permanent: false },
      { source: '/greetings', destination: '/settings/greetings', permanent: false },
      { source: '/onboarding', destination: '/users', permanent: false },
    ]
  },
}

export default nextConfig
