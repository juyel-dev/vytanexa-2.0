import type { Config } from 'tailwindcss';

// Shared brand tokens (colors/fonts/radius/shadow) — see
// VYTANEXA-BLUEPRINT.md § S01 and packages/config/design-tokens.js
const sharedPreset = require('@vytanexa/config');

const config: Config = {
  presets: [sharedPreset],
  content: [
    './src/app/**/*.{ts,tsx}',
    './src/components/**/*.{ts,tsx}',
  ],
  theme: {
    extend: {
      colors: {
        // Warm off-white canvas behind grouped card lists (More screen,
        // issue #82). Cards sit on it in plain white; kept out of the shared
        // brand preset because only app-surface layouts use it.
        paper: '#F7F5F0',
      },
      // User-app-specific layout constants, S01 § 9
      spacing: {
        'topbar': '56px',
        'navbar': '64px',
        'fab-size': '56px',
      },
      keyframes: {
        // Ribbon drops out from the blue Home hero, then settles naturally.
        'ribbon-drop': {
          '0%': { opacity: '0', transform: 'translateY(-16px) scaleY(.82)' },
          '72%': { opacity: '1', transform: 'translateY(2px) scaleY(1.02)' },
          '100%': { opacity: '1', transform: 'translateY(0) scaleY(1)' },
        },
        'ribbon-retract': {
          '0%': { opacity: '1', transform: 'translateY(0) scaleY(1)' },
          '100%': { opacity: '0', transform: 'translateY(-10px) scaleY(.94)' },
        },
        // One soft sheen wave after the ribbon has fully entered.
        'ribbon-sheen': {
          '0%': { transform: 'translateX(-140%) skewX(-18deg)', opacity: '0' },
          '15%': { opacity: '.9' },
          '100%': { transform: 'translateX(420%) skewX(-18deg)', opacity: '0' },
        },
      },
      animation: {
        'ribbon-drop': 'ribbon-drop 430ms cubic-bezier(.2,.75,.2,1) both',
        'ribbon-retract': 'ribbon-retract 340ms ease-in both',
        'ribbon-sheen': 'ribbon-sheen 850ms ease-out 460ms both',
      },
      zIndex: {
        dropdown: '100',
        sticky: '200',
        // Top app bar: above page content/sticky sub-bars, below the bottom nav.
        // (`topbar` was only defined as a spacing value, so `z-topbar` did nothing.)
        topbar: '250',
        navbar: '300',
        fab: '400',
        sheet: '500',
        modal: '600',
        toast: '700',
        overlay: '800',
        splash: '900',
      },
    },
  },
  plugins: [],
};

export default config;
