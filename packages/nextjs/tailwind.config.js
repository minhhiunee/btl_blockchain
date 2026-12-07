/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./app/**/*.{js,ts,jsx,tsx}", "./components/**/*.{js,ts,jsx,tsx}", "./utils/**/*.{js,ts,jsx,tsx}"],
  plugins: [require("daisyui")],
  darkTheme: "dark",
  darkMode: ["selector", "[data-theme='dark']"],
  daisyui: {
    themes: [
      {
        light: {
          primary: "#1D4ED8",
          "primary-content": "#FFFFFF",
          secondary: "#E8EEF9",
          "secondary-content": "#1E3A8A",
          accent: "#047857",
          "accent-content": "#FFFFFF",
          neutral: "#111827",
          "neutral-content": "#F9FAFB",
          "base-100": "#FFFFFF",
          "base-200": "#F6F7F5",
          "base-300": "#E3E6E2",
          "base-content": "#111827",
          info: "#0369A1",
          success: "#047857",
          warning: "#B45309",
          error: "#B91C1C",

          "--rounded-btn": "0.625rem",

          ".tooltip": {
            "--tooltip-tail": "6px",
          },
          ".link": {
            textUnderlineOffset: "3px",
          },
          ".link:hover": {
            opacity: "80%",
          },
        },
      },
      {
        dark: {
          primary: "#3B82F6",
          "primary-content": "#FFFFFF",
          secondary: "#1E293B",
          "secondary-content": "#E2E8F0",
          accent: "#10B981",
          "accent-content": "#042F2E",
          neutral: "#F1F5F9",
          "neutral-content": "#0C1017",
          "base-100": "#131923",
          "base-200": "#0C1017",
          "base-300": "#222B3A",
          "base-content": "#F1F5F9",
          info: "#38BDF8",
          success: "#10B981",
          warning: "#F59E0B",
          error: "#EF4444",

          "--rounded-btn": "0.625rem",

          ".tooltip": {
            "--tooltip-tail": "6px",
            "--tooltip-color": "oklch(var(--p))",
          },
          ".link": {
            textUnderlineOffset: "3px",
          },
          ".link:hover": {
            opacity: "80%",
          },
        },
      },
    ],
  },
  theme: {
    extend: {
      fontFamily: {
        sans: ["var(--font-sans)", "system-ui", "sans-serif"],
        display: ["var(--font-display)", "var(--font-sans)", "system-ui", "sans-serif"],
        mono: ["var(--font-mono)", "ui-monospace", "monospace"],
      },
      animation: {
        "pulse-fast": "pulse 1s cubic-bezier(0.4, 0, 0.6, 1) infinite",
      },
    },
  },
};
