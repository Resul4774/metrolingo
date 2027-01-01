import { defineConfig } from "@playwright/test";
const baseURL = "http://localhost:4173/metrolingo/";

export default defineConfig({
  webServer: {
    command: "npm run preview -- --port 4173 --strictPort",
    url: baseURL,
    reuseExistingServer: true,
  },
  use: {
    channel: "chrome",
    baseURL,
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  },
});
