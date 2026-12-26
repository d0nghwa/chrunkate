import { defineConfig, loadEnv } from 'vite';
import { devWorldPlugin } from './devWorldPlugin.ts';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  return {
    plugins: [devWorldPlugin(env.CHRUNKATE_WORLD_DIR)],
    worker: {
      format: 'es',
    },
    server: {
      fs: {
        allow: ['..'],
      },
    },
  };
});
