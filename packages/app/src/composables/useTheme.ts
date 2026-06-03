import { computed } from 'vue';
import { useTheme } from 'vuetify';

export function useDarkMode() {
  const theme = useTheme();
  const toggle = () => {
    theme.global.name.value = theme.global.current.value.dark ? 'light' : 'dark';
  };
  const isDark = computed(() => theme.global.current.value.dark);
  return { toggle, isDark };
}
