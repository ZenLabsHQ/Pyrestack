import { defineStore } from 'pinia';

export interface Toast {
  id: string;
  message: string;
  type: 'success' | 'error' | 'info' | 'warning';
  timeout?: number;
}

const DEFAULT_TIMEOUT = 4000;

export const useNotificationStore = defineStore('notification', {
  state: () => ({
    toasts: [] as Toast[],
  }),
  actions: {
    push(message: string, type: Toast['type'], timeout?: number): string {
      const id = crypto.randomUUID();
      const toast: Toast = { id, message, type, timeout: timeout ?? DEFAULT_TIMEOUT };
      this.toasts.push(toast);
      setTimeout(() => this.dismiss(id), toast.timeout);
      return id;
    },
    dismiss(id: string): void {
      this.toasts = this.toasts.filter((t) => t.id !== id);
    },
    success(msg: string): string {
      return this.push(msg, 'success');
    },
    error(msg: string): string {
      return this.push(msg, 'error');
    },
    info(msg: string): string {
      return this.push(msg, 'info');
    },
    warn(msg: string): string {
      return this.push(msg, 'warning');
    },
  },
});
