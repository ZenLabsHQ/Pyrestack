import type { App } from 'vue';
import type { DesignTokens } from './DesignSystem.port';

export interface UIPlugin {
  install(app: App): void;
}

/** UI framework port. Implement to wrap Vuetify, Tailwind CSS, etc. */
export interface UIFrameworkPort {
  createPlugin(tokens: DesignTokens): UIPlugin;
}
