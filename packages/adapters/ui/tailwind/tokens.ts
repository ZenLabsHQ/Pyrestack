import type { DesignTokens } from '@vue-firebase-express/shared';

/** Maps DesignTokens to tailwind.config.js `theme.extend` shape. */
export function toTailwindConfig(tokens: DesignTokens): Record<string, unknown> {
  return {
    colors: {
      primary: {
        DEFAULT: tokens.colors.primary,
        variant: tokens.colors.primaryVariant,
      },
      secondary: {
        DEFAULT: tokens.colors.secondary,
        variant: tokens.colors.secondaryVariant,
      },
      background: tokens.colors.background,
      surface: tokens.colors.surface,
      error: tokens.colors.error,
      success: tokens.colors.success,
      warning: tokens.colors.warning,
    },
    fontFamily: {
      sans: tokens.typography.fontFamily
        .split(',')
        .map((f) => f.trim().replace(/['"]/g, '')),
    },
    borderRadius: {
      sm: tokens.shape.smallBorderRadius,
      DEFAULT: tokens.shape.mediumBorderRadius,
      lg: tokens.shape.largeBorderRadius,
    },
  };
}
