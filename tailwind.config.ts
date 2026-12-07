import type { Config } from 'tailwindcss';

export default {
  content: ['./index.html', './capsule.html', './studio.html', './export.html', './snip.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        base: 'var(--bg-base)',
        elevated: 'var(--bg-elevated)',
        sunken: 'var(--bg-sunken)',
        hover: 'var(--bg-hover)',
        ink: {
          1: 'var(--ink-1)',
          2: 'var(--ink-2)',
          3: 'var(--ink-3)',
        },
        line: {
          DEFAULT: 'var(--line)',
          strong: 'var(--line-strong)',
        },
        accent: {
          DEFAULT: 'var(--accent)',
          soft: 'var(--accent-soft)',
          ink: 'var(--accent-ink)',
        },
        success: {
          DEFAULT: 'var(--success)',
          soft: 'var(--success-soft)',
        },
        danger: {
          DEFAULT: 'var(--danger)',
          soft: 'var(--danger-soft)',
        },
      },
      fontFamily: {
        ui: 'var(--font-ui)',
        serif: 'var(--font-serif)',
        mono: 'var(--font-mono)',
      },
      fontSize: {
        xs: 'var(--fs-xs)',
        sm: 'var(--fs-sm)',
        md: 'var(--fs-md)',
        lg: 'var(--fs-lg)',
        xl: 'var(--fs-xl)',
        xxl: 'var(--fs-xxl)',
      },
      borderRadius: {
        pill: 'var(--r-pill)',
        card: 'var(--r-card)',
        item: 'var(--r-item)',
        btn: 'var(--r-btn)',
      },
      boxShadow: {
        card: 'var(--shadow-card)',
        pop: 'var(--shadow-pop)',
      },
      transitionTimingFunction: {
        'ease-out': 'var(--ease-out)',
        'ease-spring': 'var(--ease-spring)',
      },
    },
  },
  plugins: [],
} satisfies Config;
