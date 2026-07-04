import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import svgr from "vite-plugin-svgr";
import path from "path";

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    svgr({
      svgrOptions: {
        icon: true,
        exportType: "named",
        namedExport: "ReactComponent",
      },
    }),
  ],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  build: {
    chunkSizeWarningLimit: 700,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules')) {
            if (/\/react\/|\/react-dom\/|\/react-router/.test(id))   return 'vendor-react';
            if (/\/recharts\//.test(id))                              return 'vendor-charts';
            if (/\/jspdf\/|\/jspdf-autotable\/|\/html2canvas\//.test(id)) return 'vendor-pdf';
            if (/\/xlsx\//.test(id))                                  return 'vendor-xlsx';
            if (/\/@supabase\//.test(id))                             return 'vendor-supabase';
            if (/\/dexie\//.test(id))                                 return 'vendor-dexie';
            if (/\/@radix-ui\/|\/lucide-react\/|\/sonner\//.test(id)) return 'vendor-ui';
          }
        },
      },
    },
  },
});
