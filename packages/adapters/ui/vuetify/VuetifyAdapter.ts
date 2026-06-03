// Pattern source: training-portal/packages/user/src/plugins/vuetify.treeshaken.ts
import type { UIFrameworkPort, UIPlugin, DesignTokens } from '@vue-firebase-express/shared';

/**
 * Vuetify 3 adapter for UIFrameworkPort.
 * Vuetify is lazy-loaded to avoid bundling when another UI framework is chosen.
 */
export class VuetifyAdapter implements UIFrameworkPort {
  createPlugin(tokens: DesignTokens): UIPlugin {
    return {
      install(app) {
        void import('vuetify').then(({ createVuetify }) => {
          return import('vuetify/styles').then(() => {
            const vuetify = createVuetify({
              theme: {
                defaultTheme: 'light',
                themes: {
                  light: {
                    colors: {
                      primary: tokens.colors.primary,
                      secondary: tokens.colors.secondary,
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
                    },
                  },
                },
              },
            });
            app.use(vuetify);
          });
        });
      },
    };
  }
}
