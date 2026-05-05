import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: ["class"],
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        desktop: "#008080",
        background: "#ffffff",
        surface: "#c0c0c0",
        border: "#808080",
        "surface-hover": "#dcdcdc",
        accent: "#000080",
        gray: {
          50: "#fcfcfc",
          100: "#f4f4f4",
          200: "#e8e8e8",
          300: "#d4d4d4",
          400: "#a0a0a0",
          500: "#606060",
          600: "#404040",
          700: "#303030",
          800: "#202020",
          900: "#000000",
        },
        severity: {
          critical: "#800000",
          high: "#ff8080",
          medium: "#ffff00",
          low: "#00ff00",
          info: "#c0c0c0",
        },
      },
      fontFamily: {
        sans: ["Tahoma", '"MS Sans Serif"', "DejaVu Sans", "Verdana", "sans-serif"],
        mono: ['"Courier New"', "Courier", "monospace"],
      },
      fontSize: {
        xs: ["10px", { lineHeight: "1.3" }],
        sm: ["11px", { lineHeight: "1.35" }],
        base: ["11px", { lineHeight: "1.35" }],
        lg: ["14px", { lineHeight: "1.3" }],
        xl: ["16px", { lineHeight: "1.25" }],
        "2xl": ["20px", { lineHeight: "1.15" }],
      },
    },
  },
  plugins: [],
};

export default config;
