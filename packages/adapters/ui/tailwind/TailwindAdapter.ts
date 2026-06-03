// Tailwind CSS is configured via PostCSS, not a Vue plugin.
// This adapter's value is toTailwindConfig() — merge its output into tailwind.config.js extend.
import type { UIFrameworkPort, UIPlugin, DesignTokens } from '@vue-firebase-express/shared';

export class TailwindAdapter implements UIFrameworkPort {
  createPlugin(_tokens: DesignTokens): UIPlugin {
    // No-op: Tailwind is applied at build time via PostCSS, not at Vue app runtime.
    // Use toTailwindConfig() from ./tokens.ts to generate tailwind.config.js theme.extend.
    return {
      install(_app) {
        // intentionally empty
      },
    };
  }
}
