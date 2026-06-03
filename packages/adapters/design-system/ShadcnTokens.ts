import type { DesignTokens } from '@vue-firebase-express/shared';

/** Shadcn/ui-inspired tokens using HSL color format. */
export const ShadcnTokens: DesignTokens = {
  colors: {
    primary: 'hsl(222.2 47.4% 11.2%)',
    primaryVariant: 'hsl(222.2 47.4% 8%)',
    secondary: 'hsl(210 40% 96.1%)',
    secondaryVariant: 'hsl(210 40% 92%)',
    background: 'hsl(0 0% 100%)',
    surface: 'hsl(0 0% 100%)',
    error: 'hsl(0 84.2% 60.2%)',
    success: 'hsl(142.1 76.2% 36.3%)',
    warning: 'hsl(45.4 93.4% 47.5%)',
    onPrimary: 'hsl(210 40% 98%)',
    onSecondary: 'hsl(222.2 47.4% 11.2%)',
    onBackground: 'hsl(222.2 84% 4.9%)',
    onSurface: 'hsl(222.2 84% 4.9%)',
    onError: 'hsl(0 0% 100%)',
  },
  typography: {
    fontFamily: "'Inter', sans-serif",
    baseFontSize: '16px',
  },
  shape: {
    smallBorderRadius: '0.375rem',
    mediumBorderRadius: '0.5rem',
    largeBorderRadius: '0.75rem',
  },
  spacing: { unit: '4px' },
};
