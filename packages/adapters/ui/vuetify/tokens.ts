import type { DesignTokens } from '@vue-firebase-express/shared';

/** Maps DesignTokens to a Vuetify ThemeDefinition colors object. */
export function toVuetifyColors(tokens: DesignTokens): Record<string, string> {
  return {
    primary: tokens.colors.primary,
    'primary-variant': tokens.colors.primaryVariant,
    secondary: tokens.colors.secondary,
    'secondary-variant': tokens.colors.secondaryVariant,
    background: tokens.colors.background,
    surface: tokens.colors.surface,
    error: tokens.colors.error,
    success: tokens.colors.success,
    warning: tokens.colors.warning,
    'on-primary': tokens.colors.onPrimary,
    'on-secondary': tokens.colors.onSecondary,
    'on-background': tokens.colors.onBackground,
    'on-surface': tokens.colors.onSurface,
    'on-error': tokens.colors.onError,
  };
}
