
// import react from '@vitejs/plugin-react'
// import { defineConfig } from 'vite'

// // https://vite.dev/config/
// export default defineConfig({
//   plugins: [
//     base44({
//       // Support for legacy code that imports the base44 SDK with @/integrations, @/entities, etc.
//       // can be removed if the code has been updated to use the new SDK imports from @base44/sdk
//       legacySDKImports: process.env.BASE44_LEGACY_SDK_IMPORTS === 'true',
//       hmrNotifier: true,
//       navigationNotifier: true,
//       analyticsTracker: true,
//       visualEditAgent: true
//     }),
//     react(),
//   ]
// });


import path from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  plugins: [
    react(),
  ],
})