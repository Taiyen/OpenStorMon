import { ThemeName } from "@dto/usersResponse.dto";
import { ConfigProvider, theme, ThemeConfig } from 'antd';
import { createContext, FC, PropsWithChildren, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useState } from 'react';
import logoWhite from "src/assets/logo-white.svg";
import { applyXmCssVars, THEMES, ThemeVars } from 'src/styles/variables';
import { ThemeUtil } from 'src/util/ThemeUtil';
import logoColor from "/openstormon-color.svg";

interface ThemeContextValue {
  // isDark: boolean;
  // setDark: (dark: boolean) => void;
  theme: ThemeVars;
  logoSrc: string;
}

const ThemeContext = createContext<ThemeContextValue>({ theme: THEMES.light, logoSrc: logoWhite });

export const useTheme = () => useContext(ThemeContext);

// antd's cssVar.key and the theme class on <html>: antd declares --ant-* under `.<key>`, next to the --xm-* vars
function getThemeKey(theme: ThemeVars): string {
  return 'xm-' + theme?.name;
}

export const ThemeProvider: FC<PropsWithChildren> = ({ children }) => {
  const [currentTheme, setCurrentTheme] = useState(() => THEMES[ThemeUtil.getThemeName()] ?? THEMES.blue);

  const logoSrc = useMemo(() => currentTheme.name === "light" ? logoColor : logoWhite, [currentTheme]);

  const context = useMemo<ThemeContextValue>(() => ({ theme: currentTheme, logoSrc: logoSrc }), [currentTheme]);

  const setTheme = useCallback((name: ThemeName) => {
    setCurrentTheme(THEMES[name] ?? THEMES.light);
    ThemeUtil.persistThemeMode(name);
  }, []);

  // layout effect: before the first paint, in the same commit as antd's new `.<key>` vars
  useLayoutEffect(() => {
    const root = document.documentElement;
    Object.values(THEMES).forEach(t => root.classList.remove(getThemeKey(t)));
    root.classList.add(getThemeKey(currentTheme));
    applyXmCssVars(currentTheme);
    root.style.colorScheme = currentTheme.name === 'dark' ? 'dark' : 'normal';
  }, [currentTheme]);

  useEffect(() => {
    setTheme(ThemeUtil.getThemeName());
    ThemeUtil.onThemeChange = setTheme;
  }, []);

  const themeConfig = useMemo<ThemeConfig>(() => ({
    algorithm: currentTheme.name === 'dark'
      ? [
        theme.darkAlgorithm,
        //theme.compactAlgorithm
      ]
      : null,// theme.compactAlgorithm,
    cssVar: { key: getThemeKey(currentTheme) },
    token: currentTheme.token,
    components: {
      ...currentTheme.components,
      Button: {
        onlyIconSize: currentTheme.token.fontSize,
      },
      Collapse: {
        contentPadding: 8
      },
      DatePicker: {
        ...currentTheme.components?.DatePicker,
        borderRadiusSM: 0
      },
      Menu: {
        itemHeight: 25,
        dropdownWidth: 140,
      },
      Notification: {
        // for soft shadow
        marginXXL: 48,
        marginLG: 24,
      },
      Table: {
        cellPaddingBlock: 4,
        cellPaddingBlockSM: 1,
        cellPaddingInlineSM: 6 // `CELL_PADDING_PX` (measureColumns.ts) must mirror this value
      },
      Tree: {
        // titleHeight: currentTheme.token.fontSize // doesn't propagate
      }
    }
  }), [currentTheme]);

  return (
    <ThemeContext.Provider value={context}>
      <ConfigProvider theme={themeConfig}>
        {children}
      </ConfigProvider>
    </ThemeContext.Provider>
  );
};
