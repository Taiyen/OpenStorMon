declare namespace Plotly {

  const Fx: {
    /**
     * Highlight data, show tooltip as on hover
     * @param graphDiv element or ID
     * @param event evt can be a mousemove event, or an object with data about what points to hover on
          {xpx,ypx[,hovermode]} - pixel locations from top left
            (with optional overriding hovermode)
          {xval,yval[,hovermode]} - data values
          [{curveNumber,(pointNumber|xval and/or yval)}] -
             array of specific points to highlight
          pointNumber is a single integer if gd.data[curveNumber] is 1D,
             or a two-element array if it's 2D
          xval and yval are data values,
             1D data may specify either or both,
             2D data must specify both
     * @param subplot subplot is an id string (default "xy")
          makes use of gl.hovermode, which can be:
            x (find the points with the closest x values, ie a column),
            closest (find the single closest point)
          internally there are two more that occasionally get used:
            y (pick out a row - only used for multiple horizontal bar charts)
            array (used when the user specifies an explicit array of points to hover on)
     * @param noHoverEvent
     * @returns
     */
    hover: (graphDiv: HTMLDivElement | string, event: { xval: Datum; }, subplot = 'xy', noHoverEvent = false) => void;

    /**
     * Remove hover effects
     * @param graphDiv  element or ID
     * @param event mouse out
     * @param subplot xy
     * @returns
     */
    unhover: (graphDiv: HTMLDivElement | string, event?, subplot?) => void;
  };

  interface PlotData {

    /**
     * Determines whether or not gaps (i.e. {nan} or missing values) in the `z` data have hover labels associated with them.
     */
    hoverongaps: boolean;

    legendgrouptitle: {
      /**
       * Sets the title of the legend group.
       */
      text: string;
    };

    /**
     * Assigns extra meta information associated with this trace that can be used in various text attributes. Attributes such as trace `name`, graph, axis and colorbar `title.text`, annotation `text` `rangeselector`, `updatemenues` and `sliders` `label` text all support `meta`. To access the trace `meta` values in an attribute in the same trace, simply use `%{meta[i]}` where `i` is the index or key of the `meta` item in question. To access trace `meta` in layout attributes, use `%{data[n[.meta[i]}` where `i` is the index or key of the `meta` and `n` is the trace index.
     */
    meta;

    /**
     * Alternate to `x`. Builds a linear space of x coordinates. Use with `dx` where `x0` is the starting coordinate and `dx` the step.
     */
    x0: number;

    /**
     * Sets the x coordinate step. See `x0` for more info.
     */
    dx: number;

    /**
     * Sets the upper bound of the color domain. Value should have the same units as in `z` and if set, `zmin` must be set as well.
     */
    zmax: number;

    /**
     * Sets the lower bound of the color domain. Value should have the same units as in `z` and if set, `zmax` must be set as well.
     */
    zmin: number;

    /**
     * Sets the layer on which this trace is displayed, relative to other SVG traces on the same subplot. SVG traces with higher `zorder` appear in front of those with lower `zorder`.
     */
    zorder: number;
  }

  interface ScatterLine {
    /**
     * Sets the line back off from the end point of the nth line segment (in px). This option is useful e.g. to avoid overlap with arrowhead markers. With "auto" the lines would trim before markers if `marker.angleref` is set to "previous"
     */
    backoff: number;
  }

  interface ColorBar {
    /**
     * Sets the orientation of the colorbar.
     */
    orientation: 'h' | 'v';
  }

  interface Layout {
    /**
     * Sets the default distance (in pixels) to look for data to draw spikelines to (-1 means no cutoff, 0 means no looking for data). As with hoverdistance, distance does not apply to area-like objects. In addition, some objects can be hovered on but will not generate spikelines, such as scatter fills.
     */
    spikedistance: number;
  }

  interface LayoutAxis {
    /**
     * Replacement text for specific tick or hover labels. For example using {US: 'USA', CA: 'Canada'} changes US to USA and CA to Canada. The labels we would have shown must match the keys exactly, after adding any tickprefix or ticksuffix. For negative numbers the minus sign symbol used (U+2212) is wider than the regular ascii dash. That means you need to use −1 instead of -1. labelalias can be used with any axis type, and both keys (if needed) and values (if desired) can include html-like tags or MathJax.
     */
    labelalias: Record<string | number, string>;
    /**
     * Hide SI prefix for 10^n if |n| is below this number. This only has an effect when `tickformat` is "SI" or "B".
     */
    minexponent: number;
  }

  interface Margin {
    /**
     * Turns on/off margin expansion computations. Legends, colorbars, updatemenus, sliders, axis rangeselector and rangeslider are allowed to push the margins by defaults.
     */
    autoexpand: boolean;
  }

  interface Legend {
    /**
     * Determines if the legend items symbols scale with their corresponding "trace" attributes or remain "constant" independent of the symbol size on the graph.
     */
    itemsizing: 'trace' | 'constant';
    /**
     * Sets the width (in px) of the legend item symbols (the part other than the title.text), greater than 30.
     */
    itemwidth: number;
  }

  interface Fonts {
    autoscale: Icon;
  }
}
