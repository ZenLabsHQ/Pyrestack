import type { DesignTokens } from '@vue-firebase-express/shared';

/** Neutral, accessible Material Design-inspired baseline palette. */
export const DefaultTokens: DesignTokens = {
  colors: {
    primary: '#1976D2',
    primaryVariant: '#1565C0',
    secondary: '#26C6DA',
    secondaryVariant: '#00ACC1',
    background: '#FAFAFA',
    surface: '#FFFFFF',
    error: '#B00020',
    success: '#388E3C',
    warning: '#F57C00',
    onPrimary: '#FFFFFF',
    onSecondary: '#000000',
    onBackground: '#000000',
    onSurface: '#000000',
    onError: '#FFFFFF',
  },
  typography: {
    fontFamily: "'Inter', 'Roboto', sans-serif",
    baseFontSize: '16px',
  },
  shape: {
    smallBorderRadius: '4px',
    mediumBorderRadius: '8px',
    largeBorderRadius: '16px',
  },
  spacing: {
    unit: '8px',
  },
};
