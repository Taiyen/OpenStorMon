import { useEffect, useState } from 'react';
import { Log } from 'src/service/log.service';

const cssVariables = ['svg-font', 'svg-text', 'svg-text-disable', 'svg-background', 'svg-fill', 'svg-fill-even-node', 'svg-node-border', 'svg-active'] as const;
type CSSVar = typeof cssVariables[number];
type CamelCase<S extends string> =
  S extends `${infer Head}-${infer Tail}` ?
  `${Head}${Capitalize<CamelCase<Tail>>}` : S;

function nameToCamelCase<Var extends CSSVar>(name: Var): CamelCase<Var> {
  return name.replace(/-([a-z])/g, (_, char) => char.toUpperCase()) as CamelCase<Var>;
}

type CSSVarCamelCase = CamelCase<CSSVar>;
export type SVGColors = Record<CSSVarCamelCase, string>;
function useGetSVGColors() {
  const [colors, setVars] = useState<SVGColors>({
    svgFill: undefined,
    svgFillEvenNode: undefined,
    svgNodeBorder: undefined,
    svgActive: undefined,
    svgBackground: undefined,
    svgText: undefined,
    svgTextDisable: undefined,
    svgFont: undefined,
  });

  useEffect(() => {
    setVars(prev => {
      const styles = getComputedStyle(document.body);
      cssVariables.forEach(name => {
        const cssValue = styles.getPropertyValue(`--${name}`).trim();
        if (!cssValue) {
          Log.debug(`Failed to load css var '${name}'!`);
          return;
        }

        prev = { ...prev, [nameToCamelCase(name)]: styles.getPropertyValue(`--${name}`).trim() };
      });

      return prev;
    });
  }, []);

  return colors;
}

export default useGetSVGColors;