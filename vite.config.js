import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import cms from "./cms/vite-plugin-cms.js";

export default defineConfig({
  // cms() only runs during `npm run dev`; production builds ignore it
  plugins: [react(), cms()],
  // the CMS chunk (only loaded on /admin) is big because of the text editor; that's expected
  build: { chunkSizeWarningLimit: 700 },
  // for testing the online CMS locally: VITE_CMS_MODE=hosted with api/cms.js running on CMS_API_PORT
  server: process.env.CMS_API_PORT ? { proxy: { "/api": `http://127.0.0.1:${process.env.CMS_API_PORT}` } } : undefined,
});
