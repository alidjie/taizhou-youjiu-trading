import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}"
  ],
  theme: {
    extend: {
      colors: {
        youjiu: {
          navy: "#07111F",
          deep: "#0B1726",
          surface: "#101E30",
          lime: "#A3E635",
          cyan: "#48C9F5",
          muted: "#9AAABD"
        }
      },
      borderRadius: {
        "youjiu": "14px",
        "youjiu-lg": "22px"
      },
      boxShadow: {
        "youjiu": "0 18px 48px rgba(0,0,0,.25)",
        "youjiu-lime": "0 10px 28px rgba(163,230,53,.18)"
      }
    }
  },
  plugins: []
};
export default config;
