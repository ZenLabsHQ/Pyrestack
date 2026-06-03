/** Flat design token contract. Adapters map this to framework-specific theme objects. */
export interface DesignTokens {
  colors: {
    primary: string;
    primaryVariant: string;
    secondary: string;
    secondaryVariant: string;
    background: string;
    surface: string;
    error: string;
    success: string;
    warning: string;
    onPrimary: string;
    onSecondary: string;
    onBackground: string;
    onSurface: string;
    onError: string;
  };
  typography: {
    fontFamily: string;
    baseFontSize: string;
  };
  shape: {
    smallBorderRadius: string;
    mediumBorderRadius: string;
    largeBorderRadius: string;
  };
  spacing: {
    unit: string;
  };
}
