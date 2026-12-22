/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      screens: { side: "1360px", short: { raw: "(max-height: 520px) and (min-width: 768px)" } },
      fontFamily: {
        sans: ["-apple-system", "BlinkMacSystemFont", '"SF Pro Display"', '"Inter Variable"', "Inter", "system-ui", "sans-serif"],
      },
      colors: {
        base: "#0B0D12",
        nutri: { DEFAULT: "#4F9DFF", 2: "#7CC4FF" },
        run: { DEFAULT: "#FF8A3D", 2: "#FFB86B" },
        rec: { DEFAULT: "#34D399", 2: "#A7F3D0" },
        gym: { DEFAULT: "#9B7BFF", 2: "#C9B8FF" },
      },
      borderRadius: { glass: "24px" },
      transitionTimingFunction: { out: "cubic-bezier(0.22, 1, 0.36, 1)" },
    },
  },
  plugins: [],
};
