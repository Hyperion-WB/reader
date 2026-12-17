export const OVERLAY_PREFS_KEY = 'moyu.desktop-overlay.v1';
export const DEFAULT_OVERLAY_PREFS = { fontSize: 19, ink: 'light' as 'light' | 'dark' };
export const limitOverlayFont = (value: number) =>
  Number.isFinite(value) ? Math.round(Math.max(12, Math.min(40, value))) : DEFAULT_OVERLAY_PREFS.fontSize;

export function parseOverlayPrefs(value: string | null): typeof DEFAULT_OVERLAY_PREFS {
  try {
    const data = JSON.parse(value ?? 'null');
    return {
      fontSize: typeof data?.fontSize === 'number' ? limitOverlayFont(data.fontSize) : DEFAULT_OVERLAY_PREFS.fontSize,
      ink: data?.ink === 'dark' ? 'dark' : 'light',
    };
  } catch {
    return { ...DEFAULT_OVERLAY_PREFS };
  }
}
