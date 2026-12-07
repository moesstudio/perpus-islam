import type { Config } from "tailwindcss";

export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        bg: "var(--color-bg)",
        surface: "var(--color-surface)",
        "surface-subtle": "var(--color-surface-subtle)",
        "paper-reader": "var(--color-paper-reader)",
        border: "var(--color-border)",
        "border-input": "var(--color-border-input)",
        text: "var(--color-text)",
        muted: "var(--color-text-muted)",
        accent: "var(--color-accent)",
        "accent-hover": "var(--color-accent-hover)",
        "on-accent": "var(--color-on-accent)",
        gold: "var(--color-gold)",
        "gold-surface": "var(--color-gold-surface)",
        danger: "var(--color-danger)",
        "danger-surface": "var(--color-danger-surface)",
        success: "var(--color-success)",
        "success-surface": "var(--color-success-surface)",
        warning: "var(--color-warning)",
        focus: "var(--color-focus)",
      },
      fontFamily: {
        display: ["var(--font-display)"],
        sans: ["var(--font-sans)"],
        "arabic-uthmanic": ["var(--font-arabic-uthmanic)"],
        "arabic-naskh": ["var(--font-arabic-naskh)"],
        "arabic-amiri": ["var(--font-arabic-amiri)"],
        "arabic-scheherazade": ["var(--font-arabic-scheherazade)"],
      },
      borderRadius: {
        sm: "var(--radius-sm)",
        md: "var(--radius-md)",
        lg: "var(--radius-lg)",
        xl: "var(--radius-xl)",
        pill: "var(--radius-pill)",
      },
      boxShadow: {
        card: "var(--shadow-card)",
        glass: "var(--shadow-glass)",
        "glass-float": "var(--shadow-glass-float)",
        pop: "var(--shadow-pop)",
      },
    },
  },
  plugins: [],
} satisfies Config;
