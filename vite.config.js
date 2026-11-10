import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

// In production the SPA is served from the same CloudFront distribution that
// routes /api/* to the Lambda backends, so API calls are same-origin. In local
// dev there's no CloudFront, so proxy /api to the staging edge (which fronts the
// staging API + registers localhost:5174 as an OIDC redirect). Override the
// target with VITE_API_PROXY if pointing elsewhere.
//
// Port 5174, not 5173: encounter-builder-web owns 5173, and lets-roll only
// registers localhost:5174/auth/callback as a party-treasure-web redirect URI.
//
// NOTE: party-treasure.staging.521studios.com is stood up by the infra-frontend
// party-treasure-cf module (bead 848p); until that lands, `npm run dev` has no
// edge to proxy to — expected.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const proxyTarget = env.VITE_API_PROXY || 'https://party-treasure.staging.521studios.com'
  return {
    plugins: [react()],
    server: {
      port: 5174,
      proxy: {
        '/api': {
          target: proxyTarget,
          changeOrigin: true,
          secure: true,
        },
      },
    },
  }
})
