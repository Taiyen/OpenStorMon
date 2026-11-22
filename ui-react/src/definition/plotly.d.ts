import type { Datum } from 'plotly.js';

// plotly.js core exports Fx at runtime but its bundled typings leave it out.
// The default export of 'plotly.js' is `typeof` this module, so adding to it here makes `Plotly.Fx` typed.
declare module 'plotly.js/src/types/core/api' {
  const Fx: {
    /**
     * Highlight data and show the tooltip as on hover
     * @param graphDiv element or ID
     * @param event pixel locations {xpx,ypx[,hovermode]}, data values {xval,yval[,hovermode]}
     *   or an array of specific points [{curveNumber,(pointNumber|xval and/or yval)}]
     * @param subplot subplot id, default "xy"
     * @param noHoverEvent suppress the plotly_hover event
     */
    hover: (graphDiv: HTMLDivElement | string, event: { xval: Datum; }, subplot?: string, noHoverEvent?: boolean) => void;

    /**
     * Remove hover effects
     * @param graphDiv element or ID
     */
    unhover: (graphDiv: HTMLDivElement | string, event?: unknown, subplot?: string) => void;
  };
}
