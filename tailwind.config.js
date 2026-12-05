/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: "class",
  content: [
    "./pages/**/*.{js,ts,jsx,tsx}",
    "./components/**/*.{js,ts,jsx,tsx}",
    "./context/**/*.{js,ts,jsx,tsx}",
    "./App.tsx",
  ],
  theme: {
    extend: {
      colors: {
        brand: {
          /* Light dashboard blue accent */
          DEFAULT: "#2563EB",
          dark: "#1D4ED8",
          mid: "#3B82F6",
          soft: "#EFF6FF",
          ink: "#171717",
          accent: "#1D4ED8",
        },
      },
      fontFamily: {
        display: [
          "Lexend",
          "Anuphan",
          "ui-sans-serif",
          "system-ui",
          "sans-serif",
        ],
        sans: [
          "Anuphan",
          "Source Sans 3",
          "Noto Sans Thai",
          "ui-sans-serif",
          "system-ui",
          "sans-serif",
        ],
      },
      boxShadow: {
        /* Flat design: borders over soft elevation */
        soft: "none",
        lift: "none",
        glow: "none",
      },
      keyframes: {
        "fade-up": {
          "0%": { opacity: "0", transform: "translateY(10px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
        "fade-in": {
          "0%": { opacity: "0" },
          "100%": { opacity: "1" },
        },
        "scale-in": {
          "0%": { opacity: "0", transform: "translateY(8px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
        "slide-up": {
          "0%": { opacity: "0", transform: "translateY(16px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
        "slide-right": {
          "0%": { opacity: "0", transform: "translateX(12px)" },
          "100%": { opacity: "1", transform: "translateX(0)" },
        },
        "progress-indeterminate": {
          "0%": { transform: "translateX(-120%)" },
          "100%": { transform: "translateX(220%)" },
        },
      },
      animation: {
        "fade-up": "fade-up 0.35s ease-out both",
        "fade-in": "fade-in 0.28s ease-out both",
        "scale-in": "scale-in 0.32s ease-out both",
        "slide-up": "slide-up 0.32s ease-out both",
        "slide-right": "slide-right 0.28s ease-out both",
        "progress-indeterminate":
          "progress-indeterminate 1.2s ease-in-out infinite",
      },
      transitionTimingFunction: {
        soft: "ease-out",
      },
      borderRadius: {
        xl: "0.5rem",
        "2xl": "0.625rem",
      },
    },
  },
  plugins: [],
};
