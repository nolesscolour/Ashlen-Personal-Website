import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import cms from "./cms/vite-plugin-cms.js";

export default defineConfig({
  // cms() only runs during `npm run dev`; production builds ignore it
  plugins: [react(), cms()],
});
