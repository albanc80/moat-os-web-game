import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    rolldownOptions: {
      onwarn(warning, warn) {
        // @xyflow/react ships react-compiler-runtime, whose "use no memo" directive is a React Compiler hint
        // with no meaning in a bundle. Drop only that one notice; every other warning still prints.
        if (warning.code === 'MODULE_LEVEL_DIRECTIVE' && warning.message.includes('react-compiler-runtime')) return;
        warn(warning);
      },
    },
  },
});
