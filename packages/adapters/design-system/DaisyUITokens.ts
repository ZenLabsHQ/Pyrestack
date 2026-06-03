import type { DesignTokens } from '@vue-firebase-express/shared';

/** DaisyUI default theme tokens. Use with TailwindAdapter. */
export const DaisyUITokens: DesignTokens = {
  colors: {
    primary: '#570df8',
    primaryVariant: '#4506cb',
    secondary: '#f000b8',
    secondaryVariant: '#bd0091',
    background: '#ffffff',
    surface: '#ffffff',
    error: '#ff5861',
    success: '#36d399',
    warning: '#fbbd23',
    onPrimary: '#ffffff',
    onSecondary: '#ffffff',
    onBackground: '#1f2937',
    onSurface: '#1f2937',
    onError: '#ffffff',
  },
  typography: {
    fontFamily: "'ui-sans-serif', 'system-ui', sans-serif",
    baseFontSize: '16px',
  },
  shape: {
    smallBorderRadius: '0.25rem',
    mediumBorderRadius: '0.5rem',
    largeBorderRadius: '1rem',
  },
  spacing: { unit: '4px' },
};
