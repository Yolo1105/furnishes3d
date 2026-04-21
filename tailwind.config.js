/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      // Room Director's design tokens — resolved via CSS variables defined in
      // globals.css. Interior-studio routes remap these to cream palette;
      // Room Director's /studio route uses its own values. See Q3 decision.
      colors: {
        background: "var(--background)",
        foreground: "var(--foreground)",
        primary: {
          DEFAULT: "var(--primary)",
          foreground: "var(--primary-foreground)",
        },
        secondary: {
          DEFAULT: "var(--secondary)",
          foreground: "var(--secondary-foreground)",
        },
        muted: {
          DEFAULT: "var(--muted)",
          foreground: "var(--muted-foreground)",
        },
        accent: {
          DEFAULT: "var(--accent)",
          foreground: "var(--accent-foreground)",
        },
        card: {
          DEFAULT: "var(--card)",
          foreground: "var(--card-foreground)",
        },
        popover: {
          DEFAULT: "var(--popover)",
          foreground: "var(--popover-foreground)",
        },
        destructive: {
          DEFAULT: "var(--destructive)",
          foreground: "var(--destructive-foreground)",
        },
        border: "var(--border)",
        input: "var(--input)",
        ring: "var(--ring)",
        cream: "var(--color-cream)",
        // Workspace panel tokens (Room Director)
        fur: {
          accent: "var(--fur-accent)",
          "accent-hover": "var(--fur-accent-hover)",
          "accent-light": "var(--fur-accent-light)",
          panel: "var(--fur-panel-bg)",
          primary: "var(--fur-text-primary)",
          secondary: "var(--fur-text-secondary)",
          muted: "var(--fur-text-muted)",
          separator: "var(--fur-separator)",
          card: "var(--fur-card)",
          "card-border": "var(--fur-card-border)",
        },
      },
      fontFamily: {
        // interior-studio baseline
        sans: ["Plus Jakarta Sans", "Inter", "ui-sans-serif", "system-ui", "sans-serif"],
        body: ["Plus Jakarta Sans", "Inter", "ui-sans-serif", "sans-serif"],
        // Room Director panels (fallback chain keeps working if fonts not loaded)
        ui: ["var(--font-manrope)", "Plus Jakarta Sans", "Inter", "sans-serif"],
        display: ["var(--font-inter-tight)", "Plus Jakarta Sans", "Inter", "sans-serif"],
        nav: ["var(--font-inter)", "Plus Jakarta Sans", "ui-sans-serif", "sans-serif"],
      },
      fontWeight: {
        light: "375",
      },
      borderRadius: {
        none: "0",
        sm: "calc(var(--radius) - 2px)",
        DEFAULT: "var(--radius)",
        md: "var(--radius)",
        lg: "calc(var(--radius) + 2px)",
        xl: "calc(var(--radius) + 4px)",
      },
    },
  },
  plugins: [],
};
