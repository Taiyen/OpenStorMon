import { beforeEach, describe, expect, it, vi } from 'vitest';
import { THEME_DARK, THEME_DEFAULT, THEME_NAME } from './ThemeUtil';

function fakeStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
    clear: () => store.clear(),
  };
}

// the theme name is cached statically, so each test needs a fresh module
async function loadThemeUtil() {
  vi.resetModules();
  return await import('./ThemeUtil');
}

describe('ThemeUtil', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', fakeStorage());
  });

  it('defaults to the default theme when nothing is stored', async () => {
    const { ThemeUtil } = await loadThemeUtil();
    expect(ThemeUtil.isThemeStored()).toBe(false);
    expect(ThemeUtil.getThemeName()).toBe(THEME_DEFAULT);
    expect(ThemeUtil.isDarkMode()).toBe(false);
  });

  it('reads a stored theme', async () => {
    localStorage.setItem(THEME_NAME, JSON.stringify(THEME_DARK));
    const { ThemeUtil } = await loadThemeUtil();
    expect(ThemeUtil.isThemeStored()).toBe(true);
    expect(ThemeUtil.getThemeName()).toBe(THEME_DARK);
    expect(ThemeUtil.isDarkMode()).toBe(true);
  });

  it('falls back to the default theme on a corrupted stored value', async () => {
    localStorage.setItem(THEME_NAME, '{oops');
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { ThemeUtil } = await loadThemeUtil();
    expect(ThemeUtil.getThemeName()).toBe(THEME_DEFAULT);
  });

  it('setTheme persists and notifies the listener', async () => {
    const { ThemeUtil } = await loadThemeUtil();
    const onChange = vi.fn();
    ThemeUtil.onThemeChange = onChange;
    ThemeUtil.setTheme(THEME_DARK);
    expect(localStorage.getItem(THEME_NAME)).toBe(JSON.stringify(THEME_DARK));
    expect(onChange).toHaveBeenCalledWith(THEME_DARK);
    expect(ThemeUtil.isDarkMode()).toBe(true);
  });

  it('color getters follow the mode', async () => {
    const { ThemeUtil, DARK_MODE_COLORS } = await loadThemeUtil();
    expect(ThemeUtil.getColor('red')).toBe('red');
    expect(ThemeUtil.getBgColor('white')).toBe('white');
    expect(ThemeUtil.getBgColorLight()).toBeUndefined();
    ThemeUtil.persistThemeMode(THEME_DARK);
    expect(ThemeUtil.getColor('red')).toBe(DARK_MODE_COLORS.color);
    expect(ThemeUtil.getBgColor('white')).toBe(DARK_MODE_COLORS.bgColor);
    expect(ThemeUtil.getBgColorLight()).toBe(DARK_MODE_COLORS.bgColorLight);
  });
});
