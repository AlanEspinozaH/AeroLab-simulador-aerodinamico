import {fileURLToPath} from 'node:url';
import {defineConfig} from 'vite';

export default defineConfig({
  build:{
    rollupOptions:{
      input:{
        tunnel:fileURLToPath(new URL('./index.html',import.meta.url)),
        cfd:fileURLToPath(new URL('./cfd.html',import.meta.url)),
        ar:fileURLToPath(new URL('./ar.html',import.meta.url)),
      },
    },
  },
});
