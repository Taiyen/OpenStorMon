import { Color } from '@const/color.constants';
export default {
  longStringHandler: {
    pageWidth: 100,
  },
  graph: {
    format: 'svg', // have to be 'svg' or 'png'
    width: 520,
    height: 148,
    pngWidth: 920,
    pngHeight: 296,
  },
  graphSummary: {
    maxItems: 10,
    columns: 2,
    labelMaxLength: 25,
  },
  // https://pdfmake.github.io/docs/0.1/document-definition-object/styling/
  pdfMake: {
    docDefinition: {
      styles: {
        h1: {
          fontSize: 24,
          bold: true,
          margin: [0, 10, 0, 5],
        },
        h2: {
          fontSize: 20,
          bold: true,
          margin: [0, 10, 0, 5],
        },
        h3: {
          fontSize: 16,
          bold: true,
          italics: true,
          margin: [0, 5, 0, 2],
        },
        h4: {
          fontSize: 12,
          bold: true,
          italics: true,
          margin: [0, 2, 0, 1],
        },
        title: {
          fontSize: 24,
          bold: true,
          marginBottom: 5,
          fillColor: Color.reporter.title.fill,
          color: Color.reporter.title.text,
          margin: [0, 0, 0, 0],
        },
        caption: {
          bold: true,
          fontSize: 12,
          margin: [0, 20, 0, 5],
        },
        generatedAt: {
        },
        textItem: {
          fontSize: 8,
        },
        tableHeader: {
          color: Color.reporter.tableHeader.text,
          fillColor: Color.reporter.tableHeader.fill,
          hLineColor: () => Color.reporter.tableLayouts.hLine,
          vLineColor: () => Color.reporter.tableLayouts.vLine,
          bold: true,
        },
        tableItemLabel: {
          bold: true,
        },
        tableItemValue: {},
        tableItemNoValue: {},
        graphSummaryItemLabel: {
          bold: false,
        },
        graphMoreItemsNote: {
          bold: false,
          italics: true,
        },
        error: {
          bold: true,
          fontSize: 11,
          color: 'black',
          margin: [0, 10, 0, 5],
        },
      },
      defaultStyle: {
        fontSize: 8,
        //  font: 'Helvetica', // Helvetica, Times or Courier can be used when useFontDefinition: 'standardFonts'
      },
      pageMargins: [40, 20, 40, 40],
    },
    tableLayouts: {
      standardTableLayout: {
        hLineWidth: () => 0.3,
        vLineWidth: () => 0.3,
        hLineColor: () => Color.reporter.tableLayouts.hLine,
        vLineColor: () => Color.reporter.tableLayouts.vLine,
      },
    },
    addPageNumberFooter: true,
    //    useFontDefinition: 'standardFonts',
    useFontDefinition: null, // e.g. 'standardFonts',  // if not specified (or incorrect), fallback to embedded Roboto fonts
    fontDefinitions: {
      // https://pdfmake.github.io/docs/0.1/fonts/standard-14-fonts/
      standardFonts: {
        Courier: {
          normal: 'Courier',
          bold: 'Courier-Bold',
          italics: 'Courier-Oblique',
          bolditalics: 'Courier-BoldOblique',
        },
        Helvetica: {
          normal: 'Helvetica',
          bold: 'Helvetica-Bold',
          italics: 'Helvetica-Oblique',
          bolditalics: 'Helvetica-BoldOblique',
        },
        Times: {
          normal: 'Times-Roman',
          bold: 'Times-Bold',
          italics: 'Times-Italic',
          bolditalics: 'Times-BoldItalic',
        },
        Symbol: {
          normal: 'Symbol',
        },
        ZapfDingbats: {
          normal: 'ZapfDingbats',
        },
      },
      /*
            // https://pdfmake.github.io/docs/0.1/getting-started/server-side/
            // If these fonts (or others) would be installed on the server to be actually used, correct path need to be specified
            robotoFonts: {
                Roboto: {
                    normal: 'fonts/Roboto-Regular.ttf',
                    bold: 'fonts/Roboto-Medium.ttf',
                    italics: 'fonts/Roboto-Italic.ttf',
                    bolditalics: 'fonts/Roboto-MediumItalic.ttf',
                }
            },
            */
    },
  },
};
