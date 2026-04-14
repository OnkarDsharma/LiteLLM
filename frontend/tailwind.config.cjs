/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        paper: "#f4f1ea",
        ink: "#1f1c16",
        accent: "#0e7c66",
        ember: "#d35f2d",
        mist: "#dfe8e4"
      },
      fontFamily: {
        display: ["'Space Grotesk'", "sans-serif"],
        mono: ["'IBM Plex Mono'", "monospace"]
      },
      boxShadow: {
        soft: "0 10px 30px rgba(31, 28, 22, 0.12)"
      }
    }
  },
  plugins: [],
};
