import { useAppStore } from '@/stores/useAppStore';
import type { AppLanguage } from './lang';

export {
  getCoverModeLabels,
  getCreateProjectTooltipContent,
  getGroupLabels,
  getNavLabels,
  pickLang,
  type AppLanguage,
} from './lang';

/**
 * Reads the currently persisted UI language outside React components (pure solvers, exports, tests).
 * Defaults safely to English ('en').
 */
export function getAppLanguage(): AppLanguage {
  try {
    return useAppStore.getState().preferences.language ?? 'en';
  } catch {
    return 'en';
  }
}

/**
 * React hook returning the active language and a typed bilingual helper `t(en, id)`.
 */
export function useLanguage() {
  const language = useAppStore((s) => s.preferences.language ?? 'en');
  const updatePreferences = useAppStore((s) => s.updatePreferences);
  return {
    language,
    setLanguage: (next: AppLanguage) => updatePreferences({ language: next }),
    t: <T,>(en: T, id: T): T => (language === 'id' ? id : en),
  };
}
