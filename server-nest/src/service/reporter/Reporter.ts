import { REPORT_ITEM_FORMAT, REPORT_ITEM_TYPE } from "@xormon/common/constants/reportItem.constants";
import { BaseDataElement, ConfigurationTableDataElement, CustomTableDataElement, HealtStatusTableDataElement, MetricTableDataElement, MultiMetricGraphDataElement, SingleMetricGraphDataElement, SingleTopTableDataElement, TextDataElement, TextStyle } from "@xormon/common/elements/reportItem.elements";
import { PlainReport, TimeRange } from "@xormon/common/report.dto";
import { PlainReportItem, SingleReportItem } from "@xormon/common/reportItem.dto";
import { TimeseriesItem } from "@xormon/common/timeseriesResponse.dto";
import { getDataSource } from "@xormon/config/dataSource";
import { HwType } from "@xormon/entity/hwType.entity";
import { ItemProperty } from "@xormon/entity/itemProperty.entity";
import { ObjectItem } from "@xormon/entity/objectItem.entity";
import { Report as ReportEntity } from "@xormon/entity/report.entity";
import { ReportFile } from "@xormon/entity/reportFile.entity";
import { logFormat } from '@xormon/service/log/Format';
import { IConfiguration, IMetric } from '@xormon/service/metrics/Classes';
import { mkdir } from "fs/promises";
import { resolve } from "path";
import { Alignment, CustomTableLayout, Node, Style, TDocumentDefinitions } from "pdfmake/interfaces";
import { pipeline } from "stream/promises";
import { In } from "typeorm";
import { v4 as uuidv4 } from 'uuid';
import * as winston from 'winston';
import { CustomTop } from "../menu/menu/CustomTop";
import { Color } from "@const/color.constants";
import { MetricsWrapper } from "../metrics/MetricsWrapper";
import { GraphData } from "./GraphData";
import { GraphDataFactory } from "./GraphData.factory";
import { MetricTools } from "./MetricTools";
import reporterConfiguration from './reporter.configuration';

import fs = require("fs");
import pdfMakeForServer = require("pdfmake");
import pdfMakeForBrowser = require("pdfmake/build/pdfmake");
import pdfFonts = require("pdfmake/build/vfs_fonts");
import { CustomGroupWrapper } from "../custom_group/CustomGroupWrapper";
import { ItemGroupWrapper } from "../custom_group/ItemGroupWrapper";
import { Box, CapacityTableBox, OverviewRequest, Page, TableBox, TableGroupBox, HistoricalReportBox, HtmlTextBox } from "@xormon/common/pageResponse.dto";
import { ACLCheck } from "../acl/ACLCheck";
import { raw, Request } from 'express';
import { ClassKey } from "@const/class.constants";;
import { Overview } from "../menu/menu/Overview";
import { User } from "../users/User";
import { User as UserEntity } from "@xormon/entity/user.entity";
import { addRootParent, isRootSubsystem, ObjectItemToArchItem } from "../metrics/Definitions";
import { Item as ItemInterface } from "@xormon/common/architecture.dto";
import { DeviceStatusBody, HealthStatus } from "../menu/menu/HealthStatus";
import { COLORS } from "@xormon/common/constants/healthStatus.constants";
import { LastValueInterval, PerformanceBuilder } from "../metrics/PerformanceBuilder";
import { ExporterValuesEnum } from "@xormon/common/constants/exporter.constants";
import { getTableInfoFromJSON } from "../menu/menu/Table";
import { CustomTable } from "@xormon/entity/customTable.entity";
import { BOX_TYPE } from "@xormon/common/constants/pageResponse.constants";
import { License } from "@xormon/config/License";
import { Class } from "@xormon/entity/class.entity";
import { Item } from "../configuration/Item";



interface ITableValues {
  [id: string]: {
    [property: string]: [value: string];
  };
}

export interface IMultiSpecification {
  [metric: string]: Partial<IMetric>;
}

export class ReporterContext {
  aclGroups: number[];
  user: UserEntity;

  async setUser(request: Request, userId: number) {
    if (userId) {
      this.user = await User.getUserById(userId, true);
    } else {
      this.user = await User.getUserByRequest(request, true);
    }
  }

  setAclGroups(groups?: number[]) {
    if (groups) {
      this.aclGroups = groups;
    } else {
      this.aclGroups = this.user.groups.map((group) => group.group_id);
    }
  }

  getUserTimezone(): string {
    return this.user && 'timezone' in this.user ? this.user.timezone : "Etc/Utc";
  }
}

class HwTypeLabel {

  private static data: Array<HwType> = undefined;
  private static hwTypeLabels: Map<string, string> = new Map();
  private static subsystemLabels: Map<string, Map<string, string>> = new Map();

  private static async initialize() {
    HwTypeLabel.data = await getDataSource().getRepository(HwType).find({
      relations: {
        subsystems: true,
      }
    });
    for (const hwt of HwTypeLabel.data) {
      HwTypeLabel.hwTypeLabels.set(hwt.hw_type, hwt.label);
      const hwtSubsystemLabels = new Map();
      if (hwt.subsystems) {
        for (const subs of hwt.subsystems) {
          hwtSubsystemLabels.set(subs.subsystem, subs.label);
        }
      }
      HwTypeLabel.subsystemLabels.set(hwt.hw_type, hwtSubsystemLabels);
    }
    return;
  }
  //will leave this code here, just to be sure we dont need it back right away
  static async getLabel(hwType: string, subsystem: string = undefined, separator = ' '): Promise<string> {
    //if (!HwTypeLabel.data) {
    //  await HwTypeLabel.initialize();
    //}
    //if (!HwTypeLabel.hwTypeLabels.has(hwType)) {
    //
    //  return undefined;
    //}
    //let result = HwTypeLabel.hwTypeLabels.get(hwType);
    //const hwtSubsystemLabels = HwTypeLabel.subsystemLabels.get(hwType);
    //if (subsystem && hwtSubsystemLabels.has(subsystem)) {
    //
    //  result += separator + hwtSubsystemLabels.get(subsystem);
    //}

    const subsystemLabel = hwType === "power" && subsystem === "vm" ? "LPAR" : (subsystem.charAt(0).toUpperCase() + subsystem.slice(1)).replaceAll('_', ' ');

    return subsystemLabel;
  }
}

class PdfMakeWrapper {

  static makeAndSave(content: any[], saveToFilePath: string, viaHtml = false): Promise<void> {
    //console.time('PdfMakeWrapper.makeAndSave');
    const pdfDoc = PdfMakeWrapper.makePdfStream(content, viaHtml);
    //console.timeEnd('PdfMakeWrapper.makeAndSave');

    const file = fs.createWriteStream(saveToFilePath);

    return pipeline(pdfDoc, file);
  }

  static makeTable(content: { caption: string, table: { head: string[], body: string[][]; }, addtitionalText: string, additionalHead?: any[]; }, includeTextFields: boolean = true) {
    let headers;
    if (content.additionalHead) {
      headers = [content.additionalHead, content.table.head.map(t => ({ text: t, style: "tableHeader", }))];
    } else {
      headers = [content.table.head.map(t => ({ text: t, style: "tableHeader", }))];
      delete content.additionalHead;
    }

    let result: any = [
      {
        text: [
          {
            text: `${content.caption}\n`,
            style: 'caption',
            lineHeight: 1,
          },
          {
            text: content.addtitionalText,
            style: 'text',
            lineHeight: 1,
          },
        ],
        // margin: [left, top, right, bottom]
        // margin: [horizontal, vertical]
        margin: [0, 20, 0, 5]
      },
      {
        layout: 'standardTableLayout',
        table: {
          headerRows: 1,
          keepWithHeaderRows: 1,
          body: [
            ...headers,
            ...content.table.body,
          ],
        },
        margin: [0, 10, 0, 10],
      }
    ];

    if (!includeTextFields) {
      result.shift();
    }

    //Make short tables unbreakable - do not put page break in them
    const unbreakable = content.table.body.length < 15;
    if (unbreakable) {
      result = {
        unbreakable: true,
        stack: result,
      };
    }
    return result;
  }

  static makePdfStream(content: any[], viaHtml = false) {
    const config = reporterConfiguration.pdfMake;
    //console.time('PdfMakeWrapper.makePdfStream');
    const docDefinition = PdfMakeWrapper.#prepareDocDefinition(content, config, viaHtml);
    //console.timeEnd('PdfMakeWrapper.makePdfStream');

    if (config.useFontDefinition && (config.useFontDefinition in config.fontDefinitions)) {
      return PdfMakeWrapper.#preparePdfStream(
        docDefinition,
        config.tableLayouts,
        config.fontDefinitions[config.useFontDefinition]
      );
    } else { // Fallback to embedded fonts
      return PdfMakeWrapper.#preparePdfStreamWithRobotoFonts(docDefinition, config.tableLayouts);
    }
  }

  static #elementHasClass = function (node: Node, className: string) {
    if (!('style' in node)) {

      return false;
    }
    if (typeof node.style === 'string') {

      return node.style === className;
    }
    if (Array.isArray(node.style)) {

      return node.style.includes(className);
    }
    return false;
  };

  static #filterEmptyNodes = function (nodes: Node[]) {
    return nodes.filter((n: Node) => !((('text' in n) && (typeof (n.text) === 'string') && n.text.trim() === '') || PdfMakeWrapper.#elementHasClass(n, 'footer')));
  };

  static #nodesAreOnSamePage = function (node1: Node, node2: Node) {
    if (node1.pageNumbers.length !== node2.pageNumbers.length) {
      return false;
    }
    for (const pageNumber of node1.pageNumbers) {
      if (!node2.pageNumbers.includes(pageNumber)) {
        return false;
      }
    }
    return true;
  };

  static #pageBreakBeforeCaption = function (currentNode: Node, followingNodesOnPage: Node[], nodesOnNextPage: Node[], previousNodesOnPage: Node[]) {
    //Keep caption together with the table
    if (PdfMakeWrapper.#elementHasClass(currentNode, 'caption')) {
      if (followingNodesOnPage.length === 0) {

        return true;
      }
      if (PdfMakeWrapper.#nodesAreOnSamePage(currentNode, followingNodesOnPage[0])) {

        return false;
      }
      //If the following content is quite long, make break before if the caption would be quite low on the page.
      return (currentNode.startPosition.top > (currentNode.startPosition.pageInnerHeight * 0.7));
    }
    return false;
  };

  static #pageBreakBeforeCaptionWhenViaHtml = function (currentNode: Node, followingNodesOnPage: Node[], nodesOnNextPage: Node[], previousNodesOnPage: Node[]) {
    //Keep caption together with the table
    if (PdfMakeWrapper.#elementHasClass(currentNode, 'caption')) {
      const followingNonEmptyNodesOnPage = PdfMakeWrapper.#filterEmptyNodes(followingNodesOnPage);
      if (followingNonEmptyNodesOnPage.length === 0) {
        return true;
      }
      return !PdfMakeWrapper.#nodesAreOnSamePage(currentNode, followingNonEmptyNodesOnPage[0]);
    }
    return false;
  };

  static #footerWithPageNumbers = function (currentPage, pageCount, pageSize) {
    return {
      text: `${currentPage.toString()} / ${pageCount}`,
      alignment: 'right',
      style: ['footer'],
      margin: [0, 5, 30, 0],
    };
  };

  // https://pdfmake.github.io/docs/0.1/document-definition-object/
  // https://pdfmake.github.io/docs/0.1/document-definition-object/styling/
  // https://pdfmake.github.io/docs/0.1/document-definition-object/page/
  static #prepareDocDefinition(content: any[], config: any, viaHtml = false): TDocumentDefinitions {
    const docDefinition = config.docDefinition ?? {};
    docDefinition['content'] = content;
    if (viaHtml) {
      docDefinition['pageBreakBefore'] = PdfMakeWrapper.#pageBreakBeforeCaptionWhenViaHtml;
    } else {
      docDefinition['pageBreakBefore'] = PdfMakeWrapper.#pageBreakBeforeCaption;
    }
    if (config.addPageNumberFooter) {
      docDefinition['footer'] = PdfMakeWrapper.#footerWithPageNumbers;
    }
    return docDefinition;
  }

  // https://pdfmake.github.io/docs/0.1/getting-started/client-side/
  static #preparePdfStreamWithRobotoFonts(docDefinition: TDocumentDefinitions, tableLayouts: { [key: string]: CustomTableLayout; }) {
    pdfMakeForBrowser.vfs = pdfFonts.vfs; // Use included Roboto fonts
    const pdfDocGenerator = pdfMakeForBrowser.createPdf(docDefinition, tableLayouts);
    const pdfDoc = pdfDocGenerator.getStream();
    pdfDoc.end();

    return pdfDoc;
  }

  // https://pdfmake.github.io/docs/0.1/getting-started/server-side/
  static #preparePdfStream(docDefinition: TDocumentDefinitions, tableLayouts: { [key: string]: CustomTableLayout; }, fonts) {
    const printer = new pdfMakeForServer(fonts);
    const pdfDoc = printer.createPdfKitDocument(docDefinition, { tableLayouts: tableLayouts });
    pdfDoc.end();

    return pdfDoc;
  }
}

/**
 * Helper class to handle strings (and their structures)
 * so that they would wrap nicely in restricted space (e.g. table fields)
 * by adding zero width spaces where considered useful
 */
class LongStringHandler {
  /**
   * Maximum allowed number of character per line
   */
  protected static pageWidth: number = reporterConfiguration.longStringHandler.pageWidth;

  private readonly maxLength: number;

  /**
   * Limit for allowed number of characters (e.g. for a given table field)
   *
   * @param maxLength
   */
  constructor(maxLength: number) {
    this.maxLength = maxLength ? maxLength : 1;
  }

  /**
   * Handles simple or structured input
   *
   * @param input Simple (string, number) or structured (array, object) input
   * @returns similar structure, but with treated strings instead of original strings or numbers
   */
  static treat(input: any): any {
    return LongStringHandler.#treatRecursively(input, LongStringHandler.pageWidth);
  }

  static #treatRecursively(input: any, maxLength: number) {
    if (['number', 'bigint'].includes(typeof (input))) {
      input = input.toString();
    }
    if (typeof (input) === 'string') {
      const handler = new LongStringHandler(maxLength);

      return handler.treatString(input);
    }
    if (input && (typeof (input) === 'object')) {
      const childMaxLength = Math.floor(LongStringHandler.pageWidth / Object.keys(input).length);
      for (const i in input) {
        input[i] = LongStringHandler.#treatRecursively(input[i], childMaxLength);
      }
    } else if (input) {
      console.warn('[GenerateReportWarning]: LongTextHandler: weird field data ', input); // Report if non empty but not any of the above
    }
    return input;
  }

  /**
   * Check's whether parts of the string which wraps automatically (separated by space/zero width space) are not too long.
   * If so, splits them by zero width space
   *
   * Source of solution idea: https://github.com/bpampuch/pdfmake/issues/204#issuecomment-294484053
   * See also https://en.wikipedia.org/wiki/Unicode_character_property
   *
   * @param input string to treat
   * @returns treated string
   */
  treatString(input: string) {
    if (input.length <= this.maxLength) {
      return input; //If substring length OK, do no further splitting
    }
    if (/\s/.test(input)) {
      //if contains whitespace, check substrings separated by whitespace
      //also replaces multiple whitespace with space
      return this.#splitAndJoin(input, /\s+/, ' ');
    }
    input = input.replace(/([,?!])([^,?!])/g, '$1\u200b$2'); //split after specific punctuation (usally used on end)
    if (input.includes('\u200b')) {
      return this.#splitAndJoin(input, '\u200b', '\u200b');
    }
    input = input.replace(/(\p{Ll})(\p{Lu})/gu, '$1\u200b$2'); //split on camel-case boundaries
    if (input.includes('\u200b')) {
      return this.#splitAndJoin(input, '\u200b', '\u200b');
    }
    input = input.replace(/(\P{L})(\p{L})/gu, '$1\u200b$2'); //split before letter sequence
    if (input.includes('\u200b')) {
      return this.#splitAndJoin(input, '\u200b', '\u200b');
    }
    input = input.replace(/(\p{L})(\P{L})/gu, '$1\u200b$2'); //split after letter sequence
    if (input.includes('\u200b')) {
      return this.#splitAndJoin(input, '\u200b', '\u200b');
    }
    input = input.replace(/([^0-9])([0-9])/g, '$1\u200b$2'); //split before numerical sequence
    if (input.includes('\u200b')) {
      return this.#splitAndJoin(input, '\u200b', '\u200b');
    }
    input = input.replace(/([0-9])([^0-9])/g, '$1\u200b$2'); //split after numerical sequence
    if (input.includes('\u200b')) {
      return this.#splitAndJoin(input, '\u200b', '\u200b');
    }
    if (/^[0-9]+$/.test(input)) {
      return this.#treatNumber(input);
    }
    if (/^\p{L}+$/u.test(input)) {
      return this.#treatWord(input);
    }
    input = input.replace(/([\p{P}\p{S}])/gu, '\u200b$1').replace(/^\u200b*/, ''); //split before each symbol or punctuation
    if (input.includes('\u200b')) {
      return this.#splitAndJoin(input, '\u200b', '\u200b');
    }
    return this.#splitAndJoin(input, '', '\u200b'); //finally, if nothing helped, make split possible anywhere within substring
  }

  #splitAndJoin(input: string, separator: string | RegExp, glue: string) {
    let parts = input.split(separator);
    for (const i in parts) {
      parts[i] = this.treatString(parts[i]);
    }
    return parts.join(glue);
  }

  /**
   * Tries to split numerical string,
   * so that, apart from first and last sequence, each part has the same number of digits, multiple of 3
   *
   * @param input numerical string
   * @returns
   */
  #treatNumber(input: string) {
    if (this.maxLength < 3) {
      return this.#splitAndJoin(input, '', '\u200b'); //If maxLength too small, just split by each digit
    }
    const length = input.length;
    const openingTripletLength = (length % 3) || 3;
    const additionalTripletsForFirstSequence = Math.floor((this.maxLength - openingTripletLength) / 3);
    const firstSequenceLegth = openingTripletLength + additionalTripletsForFirstSequence * 3;
    const nextSequenceLength = Math.floor(this.maxLength / 3) * 3;
    const parts = [];
    let i = 0;
    let start = 0;
    let end = firstSequenceLegth;
    while (start < length) {
      parts[i] = input.slice(start, end);
      i++;
      start = end;
      end += nextSequenceLength;
    }
    return parts.join('\u200b');
  }

  /**
   * Try to split the word by English syllables
   * Taking into account common English consonant digraphs and blends
   * See e.g.:
   * https://www.howmanysyllables.com/syllable_rules/divideintosyllables
   * https://literacylearn.com/teaching-consonant-blends/
   * https://scholarwithin.com/consonant-blends
   * https://literacylearn.com/teaching-consonant-blends/
   * https://en.wikipedia.org/wiki/Digraph_(orthography)
   * https://examples.yourdictionary.com/reference/examples/digraph-examples.html
   * https://mrswordsmith.com/blogs/free-resources/digraphs-double-letters
   *
   * @param input word
   * @returns
   */
  #treatWord(input: string) {
    if (this.maxLength < 3) {
      return this.#splitAndJoin(input, '', '\u200b'); //If maxLength too small, just split by each letter
    }
    const VCVRegex = /([aeiouy])((?:wr)|(?:wh)|(?:zh)|(?:th)|(?:rh)|(?:gh)|(?:ph)|(?:ch)|(?:kn)|(?:sh)|(?:sc)|(?:sk)|(?:sm)|(?:sn)|(?:st)|(?:sp)|(?:sw)|(?:sl)|(?:bl)|(?:fl)|(?:gl)|(?:cl)|(?:pl)|(?:br)|(?:cr)|(?:dr)|(?:fr)|(?:gr)|(?:pr)|(?:tr)|(?:dw)|(?:sw)|(?:tw)|(?:scr)|(?:shr)|(?:spl)|(?:spr)|(?:str)|(?:thr)|[^aeiouy\u200b])([aeiouy])/gu;
    const VCCVLazyRegex = /([aeiouy])((?:th)|(?:gh)|(?:ph)|(?:ch)|(?:ck)|(?:sh)|[^aeiouy\u200b])((?:wr)|(?:wh)|(?:zh)|(?:th)|(?:rh)|(?:gh)|(?:ph)|(?:ch)|(?:kn)|(?:sh)|(?:sc)|(?:sk)|(?:sm)|(?:sn)|(?:st)|(?:sp)|(?:sw)|(?:sl)|(?:bl)|(?:fl)|(?:gl)|(?:cl)|(?:pl)|(?:br)|(?:cr)|(?:dr)|(?:fr)|(?:gr)|(?:pr)|(?:tr)|(?:dw)|(?:sw)|(?:tw)|(?:scr)|(?:shr)|(?:spl)|(?:spr)|(?:str)|(?:thr)|[^aeiouy\u200b])([aeiouy])/gu;
    const VCCVEagerRegex = /([aeiouy])((?:zh)|(?:th)|(?:rh)|(?:gh)|(?:ph)|(?:ch)|(?:ck)|(?:sh)|(?:sc)|(?:ct)|(?:ft)|(?:lt)|(?:nt)|(?:pt)|(?:st)|(?:xt)|(?:lb)|(?:ld)|(?:lf)|(?:lk)|(?:lp)|(?:lt)|(?:nd)|(?:nk)|(?:nt)|(?:ng)|(?:sk)|(?:sp)|(?:mp)|(?:nch)|[^aeiouy\u200b])((?:wr)|(?:wh)|(?:zh)|(?:th)|(?:rh)|(?:gh)|(?:ph)|(?:ch)|(?:kn)|(?:sh)|(?:sc)|(?:sk)|(?:sm)|(?:sn)|(?:st)|(?:sp)|(?:sw)|(?:sl)|(?:bl)|(?:fl)|(?:gl)|(?:cl)|(?:pl)|(?:br)|(?:cr)|(?:dr)|(?:fr)|(?:gr)|(?:pr)|(?:tr)|(?:dw)|(?:sw)|(?:tw)|(?:scr)|(?:shr)|(?:spl)|(?:spr)|(?:str)|(?:thr)|[^aeiouy\u200b])([aeiouy])/gu;
    // Split (C)CV(VV...) clusters
    // Replacing two times because od regex match overlap
    input = input.replace(VCVRegex, '$1\u200b$2$3');
    input = input.replace(VCVRegex, '$1\u200b$2$3');
    // Split (C)CV(VV...)C(C) clusters
    input = input.replace(VCCVLazyRegex, '$1$2\u200b$3$4');
    input = input.replace(VCCVLazyRegex, '$1$2\u200b$3$4');
    input = input.replace(VCCVEagerRegex, '$1$2\u200b$3$4');
    input = input.replace(VCCVEagerRegex, '$1$2\u200b$3$4');
    // Now put some syllables together so as not to split unnecessarily
    const parts = [];
    let j = 0;
    const syllables = input.split('\u200b');
    for (let i = 0; i < syllables.length; i++) {
      if (syllables[i].length > this.maxLength) { // if the given syllable does not fit in the limit, handle it separatelly
        j += (j in parts) ? 1 : 0; // Make a new part if needed
        parts[j] = this.#splitAndJoin(syllables[i], '', '\u200b'); // Split by single letter
        j++; // ... And put coming syllables into new part
        continue;
      }
      parts[j] ??= '';
      if (parts[j].length + syllables[i].length > this.maxLength) {
        j++; // If there is not enough space in the old part, let's make a new part
        parts[j] = '';
      }
      parts[j] += syllables[i];
    }
    return parts.join('\u200b');
  }
}

interface canGetContentForPdfMake {
  getContentForPdfMake(): any;
}

class ReportTitleData implements canGetContentForPdfMake {

  title: string;

  constructor(title: string) {
    this.title = title;
  }

  getContentForPdfMake(): any {
    return [
      {
        text: " ", //Add empty space before title, as the page margin have been reduced by 20 points
        margin: [0, 10, 0, 0],
      },
      {
        table: {
          widths: ['*'],
          body: [[{
            text: this.title,
            style: 'title',
            border: [false, false, false, false]
          }]],
        }
      }
    ];
  }
}

class ReportGeneratedAtData implements canGetContentForPdfMake {

  generatedAt: Date;

  constructor(generatedAt: Date) {
    this.generatedAt = generatedAt;
  }

  getContentForPdfMake(): any {
    const formatter = new Intl.DateTimeFormat('en-GB', { dateStyle: "full", timeStyle: "medium" });
    return {
      text: `Report generated on ${formatter.format(this.generatedAt)}`,
      style: 'generatedAt'
    };
  }
}


abstract class ReportItemData implements canGetContentForPdfMake {
  reportItem: SingleReportItem;
  timeRange: TimeRange | null;
  observedItemsArray: ObjectItem[];
  observedItemIds: string[] = [];
  observedItems: { [key: string]: ObjectItem; } = {};
  graphData: GraphData;
  reportContext?: ReporterContext;

  constructor(item: SingleReportItem, timeRange: TimeRange | null = null, observedItemsArray: ObjectItem[] | [] = [], graphData?: GraphData, reportContext?: ReporterContext) {
    this.reportItem = item;
    this.timeRange = timeRange;
    this.observedItemsArray = observedItemsArray;
    this.observedItemIds = observedItemsArray.map(item => item.item_id);
    this.graphData = graphData;
    this.reportContext = reportContext;
  }

  getContentForPdfMake(): any {
    return `Not implemented yet.  format: ${this.reportItem.format}, type: ${this.reportItem.type}.`;
  }

  promiseInitialization(): Promise<ReportItemData> {
    return Promise.resolve(this);
  }

  //promisesInitialization(): Promise<ReportItemData> {
  //  return Promise.all([this]);
  //}

  private static getReportItemDataClass(item: SingleReportItem) {
    if (item.format === REPORT_ITEM_FORMAT.text) {
      return ReportTextItemData;
    }

    if (item.format === REPORT_ITEM_FORMAT.table) {
      switch (item.type) {
        case REPORT_ITEM_TYPE.custom_table:
          return ReportCustomTableItemData;
        case REPORT_ITEM_TYPE.configuration:
          return ReportConfigurationTableItemData;
        case REPORT_ITEM_TYPE.metric:
          return ReportMetricsTableItemData;
        case REPORT_ITEM_TYPE.mapping:
          return ReportMappingTableItemData;
        case REPORT_ITEM_TYPE.health_status:
          return ReportHealthStatusTableItemData;
        case REPORT_ITEM_TYPE.top:
          return ReportTopTableItemData;
        case REPORT_ITEM_TYPE.box:
          return ReportBoxTableItemData;
        default:
          return ReportUnsupportedItemData;
      }
    } else if (item.format === REPORT_ITEM_FORMAT.predefined) {
      switch (item.type) {
        case REPORT_ITEM_TYPE.health_status:
          return ReportHealthstatusPredefinedData;
      }
    }

  }

  static makeDataPromise(item: SingleReportItem, timeRange: TimeRange | null, observedItemsArray: ObjectItem[], reportContext?: ReporterContext): Promise<ReportItemData> {
    const itemDataClass = ReportItemData.getReportItemDataClass(item);

    const itemData = new itemDataClass(item, timeRange, observedItemsArray, undefined, reportContext);

    return itemData.promiseInitialization();
  }
}

abstract class ReportSupportedItemData extends ReportItemData { }

type TableOrGraphDataElement = SingleMetricGraphDataElement | MetricTableDataElement | ConfigurationTableDataElement | HealtStatusTableDataElement | SingleTopTableDataElement | CustomTableDataElement;

class ReportItemDelayedData extends ReportSupportedItemData {

  protected captionPrefix: string;
  protected hwTypeLabel: string = undefined;
  protected metricForLabel: string = undefined;
  protected contentForPdfMake: any = 'Not defined.';
  protected reloadObservedItemsWithRelations = false;
  protected timeseriesItems: TimeseriesItem[] = [];
  overrideLabel: string;
  rootParents: Map<string, { uuid: string, label: string; }> = new Map();
  metricSpecifications: IMultiSpecification = {};

  getContentForPdfMake(): any {
    return this.contentForPdfMake;
  }

  protected initItemInfo(): [string, string] {
    let hwType = undefined;
    let subsystem = undefined;

    if (!this.reportItem.hw_type && this.reportItem.class) {
      hwType = this.observedItemsArray[0].hw_type;
      subsystem = this.observedItemsArray[0].subsystem;
    } else {
      hwType = this.reportItem.hw_type;
      subsystem = this.reportItem.subsystem;
    }

    if (!hwType || !subsystem) {
      hwType = this.observedItemsArray[0].hw_type;
      subsystem = this.observedItemsArray[0].subsystem;
    }

    return [hwType, subsystem];
  }

  protected setMetricLabel(metricString: string, metricSpecification: Partial<IMetric> = undefined) {
    if (metricSpecification) {
      if (metricSpecification.label) {
        this.metricForLabel = metricSpecification.longLabel ? metricSpecification.longLabel : metricSpecification.label;
        return this.metricForLabel;
      }
      if (metricSpecification.metric) {
        this.metricForLabel = metricSpecification.metric;
        return this.metricForLabel;
      }
    }
    this.metricForLabel = metricString;

    return this.metricForLabel;
  }

  public ucfirst(text: string): string {
    return `${text.at(0).toUpperCase()}${text.slice(1)}`;
  }

  private getIntervalLabel(interval: string): string | undefined {
    if (!interval) {
      return undefined;
    }
    switch (interval) {
      case 'week':
        return 'Last Week';
      case 'month':
        return 'Last Month';
      case 'quarter':
        return 'Last 3 Months';
      case 'year':
        return 'Last Year';
      case 'day':
        return 'Last Day';
      default:
        Reporter.winstonLogger.warn(`Unknown interval ${interval}`);
        return undefined;
    }
  }

  protected getCaption(): string {
    const parts = this.overrideLabel ? [this.overrideLabel] : [this.captionPrefix, this.hwTypeLabel, this.metricForLabel];
    const rangeLabel = this.getIntervalLabel(this.reportItem.data['interval']);
    let valueType = this.reportItem.data['order_by'] ? this.reportItem.data['order_by'] : undefined;
    if (rangeLabel) {
      let part = " (";
      part += rangeLabel;
      if (valueType) {
        part += ` ${valueType}`;
        valueType = undefined;
      }
      part += ")";
      parts.push(part);
    }
    if (valueType) {
      parts.push(`(${valueType})`);
    }

    return parts.filter(x => x).join(' ');
  }

  protected getAdditionalText(): string {
    const parts = [];
    const time_range: TimeRange = this.reportItem.data['time_range'];
    if (time_range) {
      parts.push(`${Reporter.formatDate(time_range.date_from)} - ${Reporter.formatDate(time_range.date_to)}`);
    }

    return parts.filter(x => x).join(' ');
  }

  async promiseInitialization(): Promise<ReportItemData> {

    if (this.reportItem.format === "predefined" && this.reportItem.type === "health_status") {
      return this.specificPromiseInitialization();
    }

    const data = this.reportItem.data as TableOrGraphDataElement;

    let hwType = this.reportItem.hw_type ? this.reportItem.hw_type : this.reportItem.class;
    let subsystem = this.reportItem.subsystem;

    if (this.reportItem.class === 'pdf_export') {
      if (this.reportItem.type === "box") {
        return this.specificPromiseInitialization();
      }
      this.hwTypeLabel = await HwTypeLabel.getLabel(hwType, subsystem);
    }

    if (!this.observedItemIds.length) {

      return this.handleMissingData();
    }

    if (!isRootSubsystem(hwType, subsystem)) {
      await this.enhanceObservedItems();
    }

    this.observedItemsArray.forEach(item => { this.observedItems[item.item_id] = item; });
    this.observedItemIds = this.observedItemsArray.map(item => item.item_id);

    return this.specificPromiseInitialization();
  }

  protected async enhanceObservedItems(): Promise<void> {
    if (!this.observedItemsArray[0]?.parents || this.observedItemsArray[0]?.parents?.length < 1) {
      this.observedItemsArray = await Reporter.getObjectItemsWithParents(this.observedItemIds);
    }
    this.setRootParents(addRootParent(ObjectItemToArchItem(this.observedItemsArray)));
  }

  setRootParents(itemsWithParents: ItemInterface[]) {
    for (const item of itemsWithParents) {
      if (item.root_parent && 'item_id' in item.root_parent && 'label' in item.root_parent) {
        this.rootParents.set(item.item_id, {
          uuid: item.root_parent.item_id,
          label: item.root_parent.label
        });
      }
    }
  }

  getRootParentLabel(itemId: string) {
    let parentInfo = this.rootParents.get(itemId);
    return parentInfo && 'label' in parentInfo && parentInfo.label ? parentInfo.label : "";
  }

  protected async specificPromiseInitialization(): Promise<ReportItemData> {
    return Promise.resolve(this);
  }

  protected handleMissingData(): Promise<ReportItemMissingData> {
    const parts = [this.captionPrefix, this.hwTypeLabel];
    const specification = parts.filter(x => x).join(' ');

    return Promise.resolve(new ReportItemMissingData(this.reportItem, specification));
  }

  protected handleError(errorPrefix: string = 'Some Error', error?: any): Promise<ReportItemError> {
    const errorText = `${errorPrefix} when trying to render ${this.getCaption()}`;
    Reporter.winstonLogger.error(error ? `${errorText} : ${error}` : errorText);

    return Promise.resolve(new ReportItemError(this.reportItem, errorText));
  }
}

class ReportItemError extends ReportItemDelayedData {

  private error: string;

  constructor(item: SingleReportItem, error: string) {
    super(item);
    this.error = error;
  }

  getContentForPdfMake(): any {
    return {
      text: this.error,
      style: 'error',
    };
  }
}

class ReportItemMissingData extends ReportItemError {

  constructor(item: SingleReportItem, specification: string = undefined) {
    const error = specification ? `Data required for ${specification} are missing` : 'Required data are missing';
    super(item, error);
  }
}


class ReportTextItemData extends ReportSupportedItemData {

  private text: string;
  private style: TextStyle;

  constructor(item: SingleReportItem) {
    const data = item.data as TextDataElement;
    super(item);
    this.text = String(data.text).trim();
    this.style = data.style || undefined;
  }

  getContentForPdfMake(): Partial<Node> {
    return {
      text: this.text || 'wrong text data',
      style: this.style || 'textItem',
    };
  }
}

abstract class ReportTableItemData extends ReportItemDelayedData {

  protected valueColumnKeys: string[];
  protected tableValues: any;
  metricSpecifications: IMultiSpecification;

  getContentForPdfMake(): any {
    return PdfMakeWrapper.makeTable({
      caption: this.overrideLabel ? this.overrideLabel : this.getCaption(),
      addtitionalText: this.getAdditionalText(),
      table: this.getTableContent(),
    });
  }

  sortColumns(table: {}[], sortBy: string, sortOrder: string, forceType: "string" | "number" | undefined = undefined) {
    const parsed = new Map<object, number>();
    let isNumeric = forceType === "number";

    if (forceType !== "string") {
      isNumeric = true;
      for (const row of table) {
        const val = row[sortBy];
        if (!val || val === "") continue;
        const num = parseFloat(val);
        if (isNaN(num)) { isNumeric = false; break; }
        parsed.set(row, num);
      }
    }

    const dir = sortOrder === 'DESC' ? -1 : 1;

    return table.sort(function (a, b) {
      const aVal = a[sortBy], bVal = b[sortBy];
      if (!bVal || bVal === "") return -1;
      if (!aVal || aVal === "") return 1;
      if (isNumeric) {
        return dir * ((parsed.get(a) ?? parseFloat(aVal)) - (parsed.get(b) ?? parseFloat(bVal)));
      } else {
        return dir * String(aVal).localeCompare(String(bVal));
      }
    });
  }

  protected getColumnKeys(): string[] {
    return ['Item'].concat(this.valueColumnKeys);
  }

  protected getTableHead(): string[] {
    const specs = this.metricSpecifications;
    const niceLabels = this.valueColumnKeys.map(key => specs[key] ? MetricTools.makeLabel(specs[key], true) : key);

    return niceLabels;
  }

  protected getTableContent(): { head: string[], body: string[][]; } {
    const body = this.prepareTableBody(this.observedItemIds, this.observedItems, this.tableValues, this.valueColumnKeys, ' ');

    return {
      head: LongStringHandler.treat(this.getTableHead()),
      body: LongStringHandler.treat(body),
    };
  }

  protected prepareTableBody(observedItemIds: string[], observedItems: { [key: string]: ObjectItem; }, data: any, keys: Array<string>, defaultValue: string = null): Partial<(Node & Style)>[][] {
    const tableRows: Partial<(Node & Style)>[][] = [];
    let cell: Partial<(Node & Style)>;
    for (const id of observedItemIds) {
      const tableRow = [];
      for (const key of keys) {
        if (key === 'Parent') {
          const labelParent = this.getRootParentLabel(id);
          cell = { text: labelParent, style: 'tableItemLabel', alignment: 'left' };
        } else if (key === 'Item') {
          const label = observedItems[id]['label'];
          cell = { text: label, style: 'tableItemLabel', alignment: 'left' };
        } else if (data[id] && data[id][key]) {
          let align: Alignment = 'right';
          if (isNaN(+data[id][key])) {
            align = 'left';
          }
          cell = { text: String(data[id][key]), style: 'tableItemValue', alignment: align };
        } else {
          cell = { text: defaultValue, style: 'tableItemNoValue', alignment: 'center' };
        }
        tableRow.push(cell);
      }
      tableRows.push(tableRow);
    }
    return tableRows;
  }
}

class ReportConfigurationTableItemData extends ReportTableItemData {

  protected captionPrefix = 'Configuration';

  protected formatValue(data: any, keys: string[], specifications: { [key: string]: Partial<IMetric>; } | IConfiguration, observedItemIds: string[], valueType: string = "avg"): {}[] {
    let table = [];
    for (const id of observedItemIds) {
      let row = {
        id: id
      };
      for (const key of keys) {
        if (data[id] && data[id][key]) {
          const value = (valueType !== null) ? data[id][key][valueType] : data[id][key];
          const spec = specifications[key];
          row[key] = MetricTools.formatNumber(value, spec);
        }
      }
      table.push(row);
    }
    return table;
  }

  protected prepareTableBody(observedItemIds: string[], observedItems: { [key: string]: ObjectItem; }, data: any, keys: Array<string>, defaultValue: string = null): Partial<(Node & Style)>[][] {
    const tableRows: Partial<(Node & Style)>[][] = [];
    let cell: Partial<(Node & Style)>;
    for (const row of data) {
      const tableRow = [];
      for (const key of keys) {
        if (key === 'Parent') {
          const labelParent = this.getRootParentLabel(row.id);
          cell = { text: labelParent, style: 'tableItemLabel', alignment: 'left' };
        } else if (key === 'Item') {
          const label = observedItems[row.id]['label'];
          cell = { text: label, style: 'tableItemLabel', alignment: 'left' };
        } else if (row[key]) {
          let align: Alignment = 'right';
          if (isNaN(+row[key])) {
            align = 'left';
          }
          cell = { text: String(row[key]), style: 'tableItemValue', alignment: align };
        } else {
          cell = { text: defaultValue, style: 'tableItemNoValue', alignment: 'center' };
        }
        tableRow.push(cell);
      }
      tableRows.push(tableRow);
    }
    return tableRows;
  }

  protected async specificPromiseInitialization(): Promise<ReportItemData> {
    const data = this.reportItem.data as ConfigurationTableDataElement;

    if (data.tablePerItem) {
      return Promise.resolve(new ReportConfigurationTableItemSeparateData(this.reportItem, this.timeRange, this.observedItemsArray).promiseInitialization());
    }

    this.valueColumnKeys = data.property_keys ?? data.properties_key;
    if (!this.valueColumnKeys) {
      return this.handleMissingData();
    }

    const [hwType, subsystem] = this.initItemInfo();

    const classKey = this.reportItem.class ? this.reportItem.class as ClassKey : await MetricsWrapper.findClassKey(hwType);

    this.metricSpecifications = MetricsWrapper.getConfiguration(classKey, hwType, subsystem);

    let itemProperties = await getDataSource().getRepository(ItemProperty).findBy({
      item_id: In(this.observedItemIds),
      property_name: In(this.valueColumnKeys)
    });

    let moreIds = [];
    for (const property of itemProperties) {
      if (this.metricSpecifications[property.property_name] && this.metricSpecifications[property.property_name]['type'] === 'item') {
        moreIds.push(property.property_value);
      }
    }
    if (moreIds.length > 0) {
      const addtionalItems = await getDataSource().getRepository(ObjectItem).find({
        where: {
          item_id: In(moreIds),
        }
      });

      for (let i = 0; i < itemProperties.length; i++) {
        itemProperties[i];
        if (this.metricSpecifications[itemProperties[i].property_name] && this.metricSpecifications[itemProperties[i].property_name]['type'] === 'item') {
          itemProperties[i].property_value = addtionalItems.find(item => item.item_id === itemProperties[i].property_value).label;
        }
      }

    }
    const rawValues = ReportConfigurationTableItemData.processProperties(itemProperties);
    this.tableValues = this.formatValue(rawValues, this.valueColumnKeys, this.metricSpecifications, this.observedItemIds, null);

    const sortBy = data?.sort_by?.metric ? data.sort_by.metric : undefined;
    const sortOrder = data?.sort_by?.sort_order ? data.sort_by.sort_order : 'DESC';
    if (sortBy) {
      this.tableValues = this.sortColumns(this.tableValues, sortBy, sortOrder, sortBy === "ip_address" ? "string" : undefined);
    }

    this.valueColumnKeys = ['Parent', 'Item'].concat(this.valueColumnKeys);

    if (isRootSubsystem(hwType, subsystem)) {
      this.valueColumnKeys.shift();
    }

    return Promise.resolve(this);
  }

  public static processProperties(properties: Array<ItemProperty>) {
    let props = {};
    for (const property of properties) {
      if (!props[property.item_id]) {
        props[property.item_id] = {
          [property.property_name]: property.property_value
        };
      } else {
        props[property.item_id][property.property_name] = property.property_value;
      }
    }
    return props;
  }
}


abstract class ReportTablePropValData extends ReportItemDelayedData {

  protected valueColumnKeys: string[];
  protected tableValues: ITableValues;

  getContentForPdfMake(): any {
    let tables: any[] = [];
    for (const id of this.observedItemIds) {
      tables.push(PdfMakeWrapper.makeTable({
        caption: this.getCaption(id),
        addtitionalText: this.getAdditionalText(),
        table: this.getTableContent(id)
      }));
    }

    return tables;
  }

  protected getCaption(id?): string {
    return `${this.captionPrefix} - ${this.observedItems[id].label}`;
  }

  protected getTableHead(): string[] {
    return ['Property', 'Value'];
  }

  protected getTableContent(id): { head: string[], body: string[][]; } {
    const body = this.prepareTableBody(id, this.tableValues);

    return {
      head: LongStringHandler.treat(this.getTableHead()),
      body: LongStringHandler.treat(body),
    };
  }

  protected formatValues(data: any, keys: string[], specifications: { [key: string]: Partial<IMetric>; } | IConfiguration, observedItemIds: string[], valueType: string = "avg"): { [id: string]: { [key: string]: any; }; } {
    const result = {};
    for (const id of observedItemIds) {
      result[id] = {};
      for (const key of keys) {
        if (data[id] && data[id][key]) {
          const value = (valueType !== null) ? data[id][key][valueType] : data[id][key];
          const spec = specifications[key];
          result[id][key] = MetricTools.formatNumber(value, spec);
        }
      }
    }
    return result;
  }


  protected prepareTableBody(id: string, data: ITableValues): Partial<(Node & Style)>[][] {
    const tableRows: Partial<(Node & Style)>[][] = [];
    let cell: Partial<(Node & Style)>;
    const specs = this.metricSpecifications;

    for (const key in data[id]) {
      const tableRow = [];
      cell = { text: specs[key] ? MetricTools.makeLabel(specs[key], true) : key, style: 'tableItemLabel', alignment: 'left' };
      tableRow.push(cell);
      let align: Alignment = 'right';
      //if (isNaN(+data[id][key])) {
      //  align = 'left';
      //}
      cell = { text: data[id][key], style: 'tableItemValue', alignment: align };
      tableRow.push(cell);

      tableRows.push(tableRow);
    }

    return tableRows;
  }
}

class ReportConfigurationTableItemSeparateData extends ReportTablePropValData {
  protected captionPrefix = 'Configuration';

  protected async specificPromiseInitialization(): Promise<ReportItemData> {
    const data = this.reportItem.data as ConfigurationTableDataElement;
    this.valueColumnKeys = data.property_keys ?? data.properties_key;

    if (!this.valueColumnKeys) {
      return this.handleMissingData();
    }

    const [hwType, subsystem] = this.initItemInfo();
    const classKey = this.reportItem.class ? this.reportItem.class as ClassKey : await MetricsWrapper.findClassKey(hwType);
    this.metricSpecifications = MetricsWrapper.getConfigurations(classKey, [hwType], subsystem);

    let itemProperties = await getDataSource().getRepository(ItemProperty).findBy({
      item_id: In(this.observedItemIds),
      property_name: In(this.valueColumnKeys)
    });

    let moreIds = [];
    for (const property of itemProperties) {
      if (this.metricSpecifications[property.property_name] && this.metricSpecifications[property.property_name]['type'] === 'item') {
        moreIds.push(property.property_value);
      }
    }
    if (moreIds.length > 0) {
      const addtionalItems = await getDataSource().getRepository(ObjectItem).find({
        where: {
          item_id: In(moreIds),
        }
      });

      for (let i = 0; i < itemProperties.length; i++) {
        itemProperties[i];
        if (this.metricSpecifications[itemProperties[i].property_name] && this.metricSpecifications[itemProperties[i].property_name]['type'] === 'item') {
          itemProperties[i].property_value = addtionalItems.find(item => item.item_id === itemProperties[i].property_value).label;
        }
      }

    }
    const rawValues = ReportConfigurationTableItemData.processProperties(itemProperties);
    this.tableValues = this.formatValues(rawValues, this.valueColumnKeys, this.metricSpecifications, this.observedItemIds, null);

    return Promise.resolve(this);
  }
}

class ReportMetricsTableItemData extends ReportTableItemData {

  protected captionPrefix = 'Metrics';


  protected getColumnKeys(): string[] {
    return this.valueColumnKeys;
  }

  protected getTableHead(): string[] {
    const specs = this.metricSpecifications;
    const niceLabels = this.valueColumnKeys.map(key => specs[key] ? MetricTools.makeLabel(specs[key], true) : key);

    return niceLabels;
  }

  protected formatValuesLocal(data: any, keys: string[], specifications: { [key: string]: Partial<IMetric>; } | IConfiguration, observedItemIds: string[], valueType: string = "avg"): any[] {
    let rows = [];
    for (const id of observedItemIds) {
      let row = {};
      row['id'] = id;
      for (const key of keys) {
        if (data[id] && data[id][key]) {
          const value = (valueType !== null) ? data[id][key][valueType] : data[id][key];
          const spec = specifications[key];
          row[key] = MetricTools.formatNumber(value, spec);
        }
      }
      rows.push(row);
    }

    rows.sort(function (a, b) {
      return parseFloat(b[keys[0]]) - parseFloat(a[keys[0]]);
    });

    return rows;
  }

  protected prepareTableBody(observedItemIds: string[], observedItems: { [key: string]: ObjectItem; }, data: any, keys: Array<string>, defaultValue: string = null): Partial<(Node & Style)>[][] {
    const tableRows: Partial<(Node & Style)>[][] = [];
    let cell: Partial<(Node & Style)>;
    for (const row of data) {
      const tableRow = [];
      for (const key of keys) {
        if (key === 'Parent') {
          const labelParent = this.getRootParentLabel(row['id']);
          cell = { text: labelParent, style: 'tableItemLabel', alignment: 'left' };

        } else if (key === 'Item') {
          const label = observedItems[row['id']]['label'];
          cell = { text: label, style: 'tableItemLabel', alignment: 'left' };

        } else if (row[key]) {
          let align: Alignment = 'right';
          if (isNaN(+row[key])) {
            align = 'left';
          }
          cell = { text: String(row[key]), style: 'tableItemValue', alignment: align };
        } else {
          cell = { text: defaultValue, style: 'tableItemNoValue', alignment: 'center' };
        }
        tableRow.push(cell);
      }
      tableRows.push(tableRow);
    }
    return tableRows;
  }

  protected async specificPromiseInitialization(): Promise<ReportItemData> {
    const data = this.reportItem.data as MetricTableDataElement;
    this.valueColumnKeys = data.metrics;

    const [hwType, subsystem] = this.initItemInfo();
    const classKey = this.reportItem.class ? this.reportItem.class as ClassKey : await MetricsWrapper.findClassKey(hwType);

    this.metricSpecifications = await Reporter.getMetricSpecification2(this.observedItemsArray.map(item => item.item_id));

    if (!(this.valueColumnKeys)) {

      return this.handleMissingData();
    }


    let rawValues;
    const perfBuilder = new PerformanceBuilder(this.valueColumnKeys, this.observedItemIds);

    if (data.order_by !== 'max' && data.order_by !== 'avg') {
      rawValues = await perfBuilder.getLastValues(LastValueInterval.LAST_HOUR);
      for (const uuid in rawValues) {
        for (const metric in rawValues[uuid]) {
          rawValues[uuid][metric] = { [data.order_by]: rawValues[uuid][metric] };
        }
      }
    } else {
      const { start, end } = Reporter.getStartAndEnd(data.time_range, data.interval, undefined);
      await perfBuilder.aggregates(start / 1000, end / 1000, [ExporterValuesEnum.avg, ExporterValuesEnum.max]);
      rawValues = perfBuilder.getAvgMaxPerMetric();

      if (data.metrics.length == 1 && data.metrics[0] == "schedule_errored") {
        this.observedItemIds = this.observedItemIds.filter(itemId => rawValues[itemId][data.metrics[0]][data.order_by] !== null);
      }
    }

    this.tableValues = this.formatValuesLocal(rawValues, this.valueColumnKeys, this.metricSpecifications, this.observedItemIds, data.order_by);

    const sortBy = data?.sort_by?.metric ? data.sort_by.metric : data.metrics[0];
    const sortOrder = data?.sort_by?.sort_order ? data.sort_by.sort_order : 'DESC';
    this.tableValues = this.sortColumns(this.tableValues, sortBy, sortOrder);

    this.valueColumnKeys = ['Parent', 'Item'].concat(this.valueColumnKeys);

    if (isRootSubsystem(hwType, subsystem)) {
      this.valueColumnKeys.shift();
    }

    return Promise.resolve(this);
  }
}

class ReportTopTableItemData extends ReportTableItemData {

  protected captionPrefix = 'Top';
  valueColumnKeys = ['avg', 'max'];
  metricSpecification?: Partial<IMetric>;


  protected getTableHead(): string[] {
    const spec = this.metricSpecification;
    const niceLabels = this.valueColumnKeys.map(key => {
      if (key === 'Item') {
        return key;
      }
      let label = this.ucfirst(key);
      if (spec) {
        label = `${label} ${MetricTools.makeLabel(spec, true)}`;
      }
      return label;
    });

    return niceLabels;
  }

  protected formatValues(data: any, keys: string[], metricSpecification: Partial<IMetric>): { [id: string]: { [key: string]: any; }; } {
    const result = {};
    for (const row of data) {
      const id = row.item_id;
      result[id] = {};
      for (const key of keys) {
        if (row[key]) {
          result[id][key] = MetricTools.formatNumber(row[key], metricSpecification);
        }
      }
    }
    return result;
  }

  /**
   * @todo Implement using specific timeRange
   */
  protected async specificPromiseInitialization(): Promise<ReportItemData> {
    const data = this.reportItem.data as SingleTopTableDataElement;
    const metric = data.metric;
    const orderBy = data.order_by;

    const [hwType, subsystem] = this.initItemInfo();
    const classKey = this.reportItem.class ? this.reportItem.class as ClassKey : await MetricsWrapper.findClassKey(hwType);

    if (!metric) {
      return this.handleMissingData();
    }

    this.metricSpecifications = await Reporter.getMetricSpecification2(this.observedItemsArray.map(item => item.item_id));

    this.setMetricLabel(metric, this.metricSpecifications[metric]);
    let rawValues = [];

    const { start, end } = Reporter.getStartAndEnd('time_range' in data ? data.time_range : undefined, 'interval' in data ? data.interval : undefined, undefined);
    const customTop = new CustomTop(
      hwType,
      subsystem,
      [metric],
      start / 1000,
      end / 1000,
      orderBy
    );
    //this abomination most likely needs to be rewritten
    await customTop.fetchMetricsData();
    let customGroupData = customTop.getData();
    for (const key of Object.keys(customGroupData)) {
      if (this.observedItemIds.includes(key)) {
        let currentValues = {
          'item_id': key,
          'item_ids': key,
          'avg': customGroupData[key][metric].avg,
          'max': customGroupData[key][metric].max,
        };
        rawValues.push(currentValues);
      }
    }
    rawValues = this.sortColumns(rawValues, orderBy, 'DESC');
    this.valueColumnKeys = ['Item'].concat(this.valueColumnKeys);

    this.observedItemIds = rawValues.map(row => row.item_id);

    if (data.maxItems) {
      this.observedItemIds = this.observedItemIds.slice(0, data.maxItems);
    }

    this.tableValues = this.formatValues(rawValues, this.valueColumnKeys, this.metricSpecifications[metric]);

    return Promise.resolve(this);
  }
}

abstract class ReportCustomTableData extends ReportTableItemData {

  protected valueColumnKeys: string[];
  protected tableValues: any;
  protected specifications: { [key: string]: Partial<IMetric>; } | IConfiguration = {};
  protected includeText: boolean = false;

  getContentForPdfMake(): any {
    return PdfMakeWrapper.makeTable({
      caption: this.getCaption(),
      addtitionalText: this.getAdditionalText(),
      table: this.getTableContent(),
      additionalHead: this.getAddtionalHead(),
    },
      this.includeText
    );
  }

  protected formatData(data: { [key: string]: any; }) {
    let myData = data;
    for (let i = 0; i < myData.header.length; i++) {
      if (i === 0) {
        let group = {
          group: myData.header[i].value,
          colCount: 1,
        };
        myData.groups.unshift(group);
      }
      for (let j = 0; j < myData.groups.length; j++) {
        if (myData.header[i].group === myData.groups[j].group) {
          myData.groups[j].colCount = myData.groups[j].colCount ? myData.groups[j].colCount += 1 : 1;
          for (const key in myData.groups[j]) {
            myData.header[i][key] = myData.groups[j][key];
          }
          continue;
        }
      }
    }

    //console.log(JSON.stringify(myData, undefined, 2));

    return myData;
  }

  protected adjustPivot(data: any) {
    let adjustedData = data;
    let rows = [];
    for (let i = 0; i < data.header.length; i++) {
      rows.push([{ value: data.header[i].value }, { value: data.rows[0][i].value }]);
    }
    adjustedData.header = [{ value: "Property" }, { value: "Value" }];
    adjustedData.rows = rows;

    return adjustedData;
  }

  protected getColumnKeys(): string[] {
    return this.valueColumnKeys;
  }

  protected getTableHead(): string[] {
    const header = this.tableValues.header;
    const boxType = this.tableValues.type;
    let fullHeader = [];

    if (header.every(entry => !Array.isArray(entry))) {
      header.forEach(function (key) {
        let headerSpecs = "";
        let prefix = "";
        let shortcut = "";
        prefix = key.prefix ? key.prefix : "";
        shortcut = key.shortcut ? key.shortcut : "";
        if (boxType && boxType === "CapacityTableBox") {
          if (key.prefix) {
            prefix = key.prefix ? key.prefix : "";
            shortcut = key.shortcut ? key.shortcut : "B";
          }
          if (key.thermometer) {
            prefix = "%";
          }
        } else if (boxType && boxType !== "TableGroupBox") {
          prefix = key.prefix ? key.prefix : "";
          shortcut = key.shortcut ? key.shortcut : "";
          if (key.shortcut === "timestamp") {
            shortcut = "";
          }
        }

        headerSpecs = prefix ? `[${prefix}${shortcut}]` : key.unit ? `[${key.unit}]` : "[]";
        headerSpecs = headerSpecs !== "[]" ? headerSpecs : "";

        fullHeader.push(`${key.value} ${headerSpecs}`);

      });
    }

    return fullHeader;
  }

  protected setIncludeText(value: boolean) {
    this.includeText = value;
  }

  protected getAddtionalHead() {
    let tableRow = [];
    if (!this.tableValues.groups) {
      return undefined;
    }
    const groups = this.tableValues.groups;

    groups.forEach(function (group, i) {
      group.prefix = group.prefix ? group.prefix : "";
      group.shortcut = group.shortcut ? group.shortcut : "";
      let headerSpecs = `[${group.prefix}${group.shortcut}]`;

      if (i > 0) {
        for (let j = 0; j < group.colCount; j++) {
          tableRow.push({ text: `${group.group} ${headerSpecs}`, style: 'tableHeader', colSpan: group.colCount, alignment: 'center' });
        }
      } else {
        tableRow.push({ text: group.group, rowSpan: 2, style: 'tableHeader', alignment: 'center', margin: [0, 8, 0, 0] });
      }
    });

    if (this.tableValues.type === "TableGroupBox") {
      return tableRow;
    } else {
      return undefined;
    }
  }

  protected getTableContent(): { head: string[], body: string[][]; } {
    const body = this.myPrepareTableBody(this.tableValues, this.getColumnKeys(), '');

    return {
      head: LongStringHandler.treat(this.getTableHead()),
      body: LongStringHandler.treat(body),
    };
  }

  protected formatValues(data: any, keys: string[], specifications: { [key: string]: Partial<IMetric>; } | IConfiguration, observedItemIds: string[], valueType: string = "avg"): { [id: string]: { [key: string]: any; }; } {
    const result = {};
    for (const id of observedItemIds) {
      result[id] = {};
      for (const key of keys) {
        if (data[id] && data[id][key]) {
          const value = (valueType !== null) ? data[id][key][valueType] : data[id][key];
          const spec = specifications[key];
          result[id][key] = MetricTools.formatNumber(value, spec);
        }
      }
    }
    return result;
  }

  protected myPrepareTableBody(data: any, keys: Array<string>, defaultValue: string = null): string[][] {
    const tableRows: string[][] = [];

    const header = data.header;
    const rows = data.rows;

    rows.forEach(function (row, i) {
      const tableRow = [];
      header.forEach(function (key, j) {
        let cell: Partial<(Node & Style)>;
        let alignment: Alignment = key.number || key.thermometer ? "right" : "left";
        let label = row[j].value !== undefined ? row[j].value : defaultValue;
        if (key.number && !key.thermometer) {
          let value = row[j].value;
          value = Number.parseFloat(value);
          if (key.prefix) {
            value /= MetricTools.prefixToValue(key.prefix);
          }
          const precision = key.decimal;
          //this is different kind of insanity, deconstructed formatNumber function, will investigate the idea behind it later
          if (precision !== undefined) {
            value *= Math.pow(10, precision);
            value = (value > 0) ? Math.ceil(value) : Math.floor(value);
            value /= Math.pow(10, precision);
            label = value.toFixed(precision);
          }
        }

        if (key.shortcut === "timestamp") {
          // Only format raw unix-timestamp values; if the value has already
          // been formatted upstream (e.g. by getTableInfoFromJSON for custom
          // tables that declare `type: 'timestamp'`), Number(value) returns
          // NaN and we keep the upstream-formatted string.
          const ts = Number(row[j].value);
          if (!isNaN(ts) && ts > 0) {
            label = new Date(ts * 1000).toISOString();
          }
        }

        cell = { text: label, style: 'tableItemValue', alignment: alignment };
        if (key.thermometer) {
          if (+label >= 95) {
            cell.fillColor = "red";
            cell.color = '#fff';
          } else if (+label >= 80) {
            cell.fillColor = "#ffbd4f";
            cell.color = '#fff';
          } else {
            cell.fillColor = "#008000";
            cell.color = '#fff';
          }
        }

        if (row[j].bgColor) {
          cell.fillColor = row[j].bgColor;
          cell.color = '#fff';
        }

        tableRow.push(cell);
      });

      tableRows.push(tableRow);
    });

    return tableRows;
  }
}

class ReportHealthstatusPredefinedData extends ReportCustomTableData {

  protected captionPrefix = 'Global Health Status';
  metricSpecification?: Partial<IMetric>;

  protected formatData(data: { [key: string]: any; }) {
    let myData = data;
    for (let i = 0; i < myData.header.length; i++) {
      if (i === 0) {
        let group = {
          group: myData.header[i].value,
          colCount: 1,
        };
        myData.groups.unshift(group);
      }
      for (let j = 0; j < myData.groups.length; j++) {
        if (myData.header[i].group === myData.groups[j].group) {
          myData.groups[j].colCount = myData.groups[j].colCount ? myData.groups[j].colCount += 1 : 1;
          for (const key in myData.groups[j]) {
            myData.header[i][key] = myData.groups[j][key];
          }
          continue;
        }
      }
    }

    return myData;
  }

  protected async specificPromiseInitialization(): Promise<ReportItemData> {
    const data = this.reportItem.data as HealtStatusTableDataElement;
    let deviceStatuses: DeviceStatusBody[] = await (new HealthStatus().setAclGroups(this.reportContext?.aclGroups).getGlobalStatus(undefined, undefined, undefined));
    const score = HealthStatus.getScoreForSorting();

    deviceStatuses.sort(function (a, b) {
      let aliasScore = (a["name"] as string).localeCompare((b["name"] as string), undefined, { numeric: true, sensitivity: 'base' });
      let aScore = (score[a["health"]] + score[a["connection"]] + score[a["data"]]);
      let bScore = (score[b["health"]] + score[b["connection"]] + score[b["data"]]);

      return aScore > (bScore + aliasScore) ? -1 : 1;
    });

    deviceStatuses = deviceStatuses.map(device => {
      return {
        ...device,
        reason: device?.reason.length > 120 ? device.reason.substring(0, 120) + '...' : device.reason,
      };
    });
    if (data.statuses) {
      deviceStatuses.filter(status => data.statuses ? data.statuses.includes(status.health) : true);
    }
    if (data.ignore_reason) {
      deviceStatuses.filter(status => (status?.reason.includes(data.ignore_reason)) ? false : true);
    }

    this.valueColumnKeys = [
      'health',
      'connection',
      'data',
      'name',
      'parent',
      'class',
      'hwTypeLabel',
      'reason',
    ];
    this.tableValues = {
      header: [
        { value: 'Health', },
        { value: 'Connection', },
        { value: 'Data', },
        { value: 'Name', },
        { value: 'Parent', },
        { value: 'Class', },
        { value: 'HW Type', },
        { value: 'Reason', },
      ],
      rows: deviceStatuses,
    };
    return Promise.resolve(this);
  }

  protected myPrepareTableBody(data: any, keys: Array<string>, defaultValue: string = null): string[][] {
    const tableRows: string[][] = [];

    for (const row of data.rows) {
      const tableRow = [];
      for (const header of this.valueColumnKeys) {
        let cell: Partial<(Node & Style)>;
        let alignment: Alignment = "left";// : "left";
        let label = row[header] !== undefined ? row[header] : defaultValue;

        cell = { text: label, style: 'tableItemValue', alignment: alignment };

        if (header == 'health' || header == 'connection' || header == 'data') {
          cell.text = "";
          cell.fillColor = COLORS[row[header]];
          cell.color = '#fff';
        }

        tableRow.push(cell);
      }

      tableRows.push(tableRow);
    }

    return tableRows;
  }
}

class ReportBoxTableItemData extends ReportCustomTableData {

  protected captionPrefix = 'TableBox';
  metricSpecification?: Partial<IMetric>;

  protected formatData(data: { [key: string]: any; }) {
    let myData = data;
    for (let i = 0; i < myData.header.length; i++) {
      if (i === 0) {
        let group = {
          group: myData.header[i].value,
          colCount: 1,
        };
        myData.groups.unshift(group);
      }
      for (let j = 0; j < myData.groups.length; j++) {
        if (myData.header[i].group === myData.groups[j].group) {
          myData.groups[j].colCount = myData.groups[j].colCount ? myData.groups[j].colCount += 1 : 1;
          for (const key in myData.groups[j]) {
            myData.header[i][key] = myData.groups[j][key];
          }
          continue;
        }
      }
    }

    //console.log(JSON.stringify(myData, undefined, 2));

    return myData;
  }

  protected adjustPivot(data: any) {
    let adjustedData = data;
    let rows = [];
    for (let i = 0; i < data.header.length; i++) {
      rows.push([{ value: data.header[i].value }, { value: data.rows[0][i].value }]);
    }
    adjustedData.header = [{ value: "Property" }, { value: "Value" }];
    adjustedData.rows = rows;

    return adjustedData;
  }

  /**
   * @todo Implement using specific timeRange
   */
  protected async specificPromiseInitialization(): Promise<ReportItemData> {
    const data = this.reportItem.data as Box;
    this.metricSpecification = undefined;
    //this.setMetricLabel(metric, this.metricSpecification);
    let header = [];
    let rawValues = [];

    this.overrideLabel = this.reportItem.data['label'] ? this.reportItem.data['label'] : undefined;
    this.includeText = this.overrideLabel ? true : false;
    if (data.type === "CapacityTableBox" || data.type === "TableBox") {
      let newData = data as TableBox;
      for (const obj of newData.header) {
        if ('value' in obj && obj.value) {
          header.push(obj.value.toString());
        }
      }

      this.valueColumnKeys = header;
      this.tableValues = newData;
    } else if (data.type === "TableGroupBox") {
      let newData = data;
      for (const obj of newData['header']) {
        if ('value' in obj && obj.value) {
          header.push(obj.value.toString());
        }
      }

      this.valueColumnKeys = header;
      this.tableValues = this.formatData(newData);
    } else if (data.type === "TablePivotBox") {
      this.tableValues = this.adjustPivot(data);
      this.valueColumnKeys = ["Property", "Value"];
    } else {

      return this.handleMissingData();
    }

    return Promise.resolve(this);
  }
}
class ReportCustomTableItemData extends ReportCustomTableData {

  protected captionPrefix = 'Custom';
  metricSpecification?: Partial<IMetric>;

  /**
   * @todo Implement using specific timeRange
   */
  protected async specificPromiseInitialization(): Promise<ReportItemData> {
    const [hwType, subsystem] = this.initItemInfo();
    const classKey = this.reportItem.class ? this.reportItem.class as ClassKey : await MetricsWrapper.findClassKey(hwType);
    const confDefinitions = MetricsWrapper.getConfiguration(this.reportItem.class as ClassKey, this.reportItem.hw_type, this.reportItem.subsystem);

    const data = this.reportItem.data as CustomTableDataElement;

    const [jsonBody, tableDefinitions] = await MetricsWrapper.getCustomTableData(classKey, hwType, subsystem, this.observedItemIds, data);
    if (!tableDefinitions || !jsonBody || !('table_contents' in jsonBody)) {
      return this.handleMissingData();
    }

    let table = JSON.parse(jsonBody.table_contents);
    const sortBy = data?.sort_by?.metric ? data.sort_by.metric : undefined;
    const sortOrder = data?.sort_by?.sort_order ? data.sort_by.sort_order : 'DESC';
    if (sortBy) {
      this.sortColumns(table, sortBy, sortOrder, sortBy === "ip_address" ? "string" : undefined);
    }
    // customTable property definitions (e.g. timestamp shortcut/unit) live in
    // the table-specific `properties` array and aren't part of the subsystem's
    // regular `configuration`. Merge them in so getTableInfoFromJSON sees
    // per-column hints (label, unit, shortcut, type) for columns that exist
    // only in this custom table.
    const customProps: IConfiguration = {};
    const customTableDefinitions = MetricsWrapper.getCustomTableDefinitions(classKey, hwType, subsystem);
    for (const prop of customTableDefinitions[data.tablename]?.properties ?? []) {
      const key = Object.keys(prop)[0];
      if (key) customProps[key] = prop[key];
    }
    const mergedDefinitions: IConfiguration = { ...confDefinitions, ...customProps };
    const body = getTableInfoFromJSON(table, tableDefinitions, mergedDefinitions);
    // BODY
    //{
    //  "header": [
    //    {
    //      "property": "Node",
    //      "value": "Node",
    //      "label": "Node"
    //    },
    //  ],
    //  "rows": [
    //    [
    //      {
    //        "order": 0,
    //        "value": "D-BPCDBRB_"
    //      },
    //    ]
    //  ]
    //}

    this.tableValues = body;

    if (!this.tableValues) {
      return this.handleMissingData();
    }

    return Promise.resolve(this);
  }
}

class ReportMappingTableItemData extends ReportCustomTableData {

  protected captionPrefix = 'Mapping';

  protected async specificPromiseInitialization(): Promise<ReportItemData> {
    const subsystem = this.reportItem.subsystem;
    this.valueColumnKeys = ["Host", "Device", "Volume"];
    this.setIncludeText(true);
    this.setCaptionPrefix(`Mapping ${subsystem}`);
    const allowSubsystems = ['host', 'device', 'volume'];

    let tableBody = [];
    let hosts = [];
    if (allowSubsystems.includes(subsystem)) {
      hosts = await getDataSource().getRepository(ObjectItem).find({
        where: {
          hw_type_entity: {
            class: ClassKey.STORAGE
          },
          subsystem: 'host',
          item_id: subsystem === "host" ? In(this.observedItemIds) : undefined,
          parents: {
            _parent: {
              subsystem: 'device',
              item_id: subsystem === "device" ? In(this.observedItemIds) : undefined
            }
          },
          children: {
            _child: {
              subsystem: 'volume',
              item_id: subsystem === "volume" ? In(this.observedItemIds) : undefined,
            }
          }
        },
        relations: {
          children: {
            _child: true
          },
          parents: {
            _parent: true
          },
          hw_type_entity: true
        }
      });
    }

    let header = [];
    console.dir(this.observedItemIds);
    if (subsystem === "host") {
      header = [{ value: "Host" }, { value: "Device" }, { value: "Volumes" }];

      for (const hostInfo of hosts) {
        let children = [];
        for (const child of hostInfo.children) {
          children.push(child._child.label);
        }
        tableBody.push([{ value: hostInfo.label }, { value: hostInfo.parents[0]._parent.label }, { value: children.join(", ") }]);
      }
    }

    if (["volume", "device"].includes(subsystem)) {
      let volumeHostMap = {};
      let volumeParent = {};
      let volumeName = {};

      header = [{ value: "Volume" }, { value: "Device" }, { value: "Hosts" }];
      for (const hostInfo of hosts) {
        for (const child of hostInfo.children) {
          if (!volumeHostMap[child._child.item_id] || volumeHostMap[child._child.item_id].length < 1) {
            volumeHostMap[child._child.item_id] = [];
          }
          volumeHostMap[child._child.item_id].push(hostInfo.label);

          if (!volumeParent[child._child.item_id]) {
            volumeParent[child._child.item_id] = hostInfo.parents[0]._parent.label;
          }
          if (!volumeName[child._child.item_id]) {
            volumeName[child._child.item_id] = child._child.label;
          }
        }
      }
      for (const volumeId in volumeHostMap) {
        tableBody.push([{ value: volumeName[volumeId] ?? volumeId }, { value: volumeParent[volumeId] }, { value: volumeHostMap[volumeId].join(", ") }]);
      }
    }

    tableBody.sort((a, b) => String(a[0].value).localeCompare(String(b[0].value)));

    this.tableValues = {
      type: "Mapping",
      header: header,
      rows: tableBody,
    };

    return Promise.resolve(this);
  }

  protected setCaptionPrefix(caption: string) {
    this.captionPrefix = caption;
  }
}

class ReportHealthStatusTableItemData extends ReportTableItemData {

  protected captionPrefix = 'Health status';

  protected modifyCaptionPrefix(partsToAdd: string[]) {
    this.captionPrefix += ` (${partsToAdd.filter(item => item !== undefined).join(" ")})`;
  }

  protected getTableContent() {

    const body = this.tableValues;

    return {
      head: ['Status', 'Item', 'Last Update', 'Reason'],
      body: LongStringHandler.treat(body),
    };
  }

  protected async specificPromiseInitialization(): Promise<ReportItemData> {
    const deviceStatuses = await new HealthStatus().setAclGroups(this.reportContext?.aclGroups ?? []).getGlobalStatus(undefined, undefined, [this.reportItem.subsystem], this.observedItemIds);
    const hsData = this.reportItem.data as HealtStatusTableDataElement;
    this.modifyCaptionPrefix([this.reportItem.class, this.reportItem.hw_type, this.reportItem.subsystem]);
    this.tableValues = deviceStatuses.filter(status => hsData.statuses ? hsData.statuses.includes(status.health) : true)
      .filter(status => (hsData.ignore_reason && status?.reason.includes(hsData.ignore_reason)) ? false : true).map(device => {

        return [
          COLORS[device.health] ? { text: device.health, style: 'tableItemValue', fillColor: COLORS[device.health] }
            : { text: device.health, style: 'tableItemValue', fillColor: "blue" },
          device.name,
          Reporter.formatDate(device.healthUpdatedAt),
          device.reason
        ];
      });


    return Promise.resolve(this);
  }
}

class ReportGraphItemData extends ReportItemDelayedData {

  protected format: 'svg' | 'png';
  protected width: number;
  protected height: number;
  protected image: string;
  protected maxItems: number;
  protected tables: { body: { parent: string, label: string, avg: number, max: number, color: string, metric: string; }[]; }[];
  protected includeParent: boolean;
  metricSpecifications: IMultiSpecification = {};
  graphData: GraphData;

  getContentForPdfMake(): any {
    let result: any = [
      {
        text: this.getCaption(),
        style: 'caption',
      },
      this.formatImage(),
      this.formatTables(),
    ];
    const graphSummaryMaxAllowedItems = this.maxItems !== undefined ? this.maxItems : ReportGraphItemData.getGraphSummaryMaxItems();
    const graphSummaryTotalItems = this.observedItemIds.length;
    if (graphSummaryMaxAllowedItems > 0 && graphSummaryTotalItems > graphSummaryMaxAllowedItems) {
      result.push({
        text: `Note: Out of a total of ${graphSummaryTotalItems} items only the first ${graphSummaryMaxAllowedItems} are listed here.`,
        style: 'graphMoreItemsNote',
      });
    }
    result = {
      unbreakable: false,
      stack: result,
    };
    return result;
  }

  private formatImage() {
    let imageElement = (this.format === 'svg') ? { svg: this.image } : { image: `data:image/png;base64,${this.image}` };
    if (this.width) {
      imageElement['width'] = this.width;
    }
    if (this.height) {
      imageElement['height'] = this.height;
    }
    return imageElement;
  }

  protected formatTable(table: { body: { parent: string, label: string, avg: number, max: number, color: string; }[]; }, unitString: string, includeParent: boolean = false) {
    const widths = includeParent ? [3, '*', '*', 'auto', 'auto']
      : [3, '*', 'auto', 'auto'];

    const items = includeParent ? ['', { text: 'Parent', alignment: 'center' }, { text: 'Item', alignment: 'center' }]
      : [{ text: 'Item', colSpan: 2, alignment: 'center' }, ''];

    const body = (includeParent, parent) => {
      return includeParent ? [{ text: parent, noWrap: true, style: 'graphSummaryItemLabel', alignment: 'left', margin: [0, -2] }]
        : [];
    };

    return {
      layout: 'standardTableLayout',
      table: {
        headerRows: 1,
        keepWithHeaderRows: 1,
        widths: widths,
        body: [
          [
            ...items,
            { text: `Avg${unitString}`, alignment: 'center' },
            { text: `Max${unitString}`, alignment: 'center' },
          ],
          ...table.body.map(({ parent, label, avg, max, color }) => [
            { fillColor: color, text: '', margin: [0, -2] },
            ...body(includeParent, parent),
            { text: label, noWrap: true, style: 'graphSummaryItemLabel', alignment: 'left', margin: [0, -2] },
            { text: avg, alignment: 'right', margin: [0, -2] },
            { text: max, alignment: 'right', margin: [0, -2] },
          ]),
        ],
      },
    };
  }

  protected formatTables() {
    const ms = this.graphData.getMetricSpecification();
    let unitString = (ms && 'unit' in ms && ms.unit) ? MetricTools.makeUnitString(ms.unit, ms.defaultPrefix) : '';
    unitString = unitString ? `\n [${unitString}]` : '';
    return {
      columnGap: 10,
      columns:
        (this.tables.length > 1) ?
          this.tables.map(t => this.formatTable(t, unitString, this.includeParent))
          :
          [
            this.formatTable(this.tables[0], unitString, this.includeParent),
            { width: '50%', text: '' },
          ]
    };
  }

  protected static addImageProperties(graphData: GraphData, config) {
    graphData.format = config.format;
    graphData.width = (graphData.format === "png") ? config.pngWidth : config.width;
    graphData.height = (graphData.format === "png") ? config.pngHeight : config.height;

    return graphData;
  }

  /**
   *
   * @returns Maximum allowed number of items in graph summary
   */
  public static getGraphSummaryMaxItems(): number {
    return reporterConfiguration.graphSummary.maxItems;
  }

  makeGraphTables(items: Array<TimeseriesItem>, maxItems: number): { body: { parent: string, label: string, avg: number, max: number, color: string, metric: string; }[]; }[] {
    const maxLength = reporterConfiguration.graphSummary.labelMaxLength;
    const columns = reporterConfiguration.graphSummary.columns;
    const maxItemsInLegend = maxItems !== undefined ? maxItems : ReportGraphItemData.getGraphSummaryMaxItems();

    const tableRows: {}[] = [];
    const limit = items.length < maxItemsInLegend || maxItemsInLegend === 0 ? items.length : maxItemsInLegend;
    for (let i = 0; i < limit; i++) {
      const timeserieItem = items[i];
      let parent = this.includeParent ? this.getRootParentLabel(timeserieItem.metadata.uuid) : undefined;
      let label = timeserieItem.metadata.name;

      if (label.length > maxLength) {
        label = label.substring(0, maxLength - 3) + '...';
      }

      let tableRow = {
        parent: parent,
        label: label,
        metric: this.metricSpecifications[timeserieItem.metadata.metric]?.label,
        //    ? this.metricSpecifications[timeserieItem.metadata.metric].longLabel : this.metricSpecifications[timeserieItem.metadata.metric].label,
        avg: MetricTools.formatNumber(timeserieItem.metadata.avg, this.metricSpecifications[timeserieItem.metadata.metric]),
        max: MetricTools.formatNumber(timeserieItem.metadata.max, this.metricSpecifications[timeserieItem.metadata.metric]),
        color: Color.getIndexColor(i),
      };
      tableRows.push(tableRow);
    }
    const sepNumber = this.includeParent ? limit : Math.ceil(limit / columns) < 6 ? 5 : Math.ceil((limit / columns));
    const tables = [];
    for (let i = 0; i < columns; i++) {
      const part = tableRows.slice(i * sepNumber, (i + 1) * sepNumber);
      if (part.length) {
        tables.push({ body: part });
      }
    }
    return tables;
  }

  protected graphSetup() {
    this.width = reporterConfiguration.graph.width;
    this.height = reporterConfiguration.graph.height;
    const format = reporterConfiguration.graph.format;
    if (format === "svg" || format === "png") {
      this.format = format;
    } else {

      return this.handleError(`Format '${format}' is not supported`);
    }
  }

  protected async specificPromiseInitialization(): Promise<ReportItemData> {
    this.graphSetup();

    const [hwType, subsystem] = this.initItemInfo();

    const data = this.reportItem.data as SingleMetricGraphDataElement;

    this.includeParent = isRootSubsystem(hwType, subsystem) ? false : true;

    const interval = data.interval;
    this.timeRange = data.time_range;

    if (!(data.metric && (interval || this.timeRange))) {
      return this.handleMissingData();
    }

    //this.graphData = Reporter.prepareGraphData(this.reportItem.data as MultiMetricGraphDataElement, this.observedItemIds, this.observedItemsArray, this.timeRange);
    //this.graphData.addImageProperties(reporterConfiguration.graph);
    //this.graphData = await GraphDataFactory.collectRawData(this.graphData);

    this.overrideLabel = this.reportItem.data['overrideLabel'] ? this.reportItem.data['overrideLabel'] : undefined;
    this.graphData.metrics = [data.metric];
    this.setMaxItems(data.maxItems);
    this.graphData.processRawData();
    let items: Array<TimeseriesItem> = this.graphData.getTimeserieItems();
    this.metricSpecifications = this.graphData.getMetricSpecifications();
    this.setMetricLabel(data.metric, this.metricSpecifications[data.metric]);
    this.graphData.setMetricSpecification(this.metricSpecifications[data.metric]);


    if (this.observedItemIds.length < 1) {
      return this.handleError('No item ids found');
    } else if (items.length < 1) {
      return this.handleError('No data found');
    } else if (!this.metricSpecifications[data.metric]) {
      return this.handleError('No metric definitions found');
    }
    //console.time('makeGraphTables');
    this.tables = this.makeGraphTables(items, this.maxItems);
    //console.timeEnd('makeGraphTables');
    try {
      const random = Math.random();
      //console.time('graphImageData' + this.graphData.metrics + random);
      this.image = await GraphDataFactory.getGraphImageData(this.graphData);
      //console.timeEnd('graphImageData' + this.graphData.metrics + random);
    } catch (e) {

      return this.handleError('An error occured', e);
    }
    return Promise.resolve(this);
  }

  setMaxItems(maxItems: number) {
    this.maxItems = maxItems !== undefined ? +maxItems : undefined;
  }
}


class ReportMultiMetricGraphItemData extends ReportGraphItemData {
  protected captionPrefix = undefined;
  metricSpecifications: IMultiSpecification;


  makeGraphTables(items: Array<TimeseriesItem>, maxItems: number): { body: { parent: string, label: string, avg: number, max: number, color: string, metric: string; }[]; }[] {
    const maxLength = reporterConfiguration.graphSummary.labelMaxLength;
    const columns = reporterConfiguration.graphSummary.columns;
    const maxItemsInLegend = maxItems !== undefined ? maxItems : ReportGraphItemData.getGraphSummaryMaxItems();

    const tableRows: {}[] = [];
    let limit = items.length < maxItemsInLegend || maxItemsInLegend === 0 ? items.length : maxItemsInLegend;

    const limitItems = items.slice(0, limit + 1).map(item => item.metadata.uuid);
    limit = limit * this.reportItem.data['metrics'].length;
    const filteredItems = items.filter(item => limitItems.includes(item.metadata.uuid));

    for (let i = 0; i < filteredItems.length; i++) {

      const timeserieItem = filteredItems[i];
      let parent = this.includeParent ? this.getRootParentLabel(timeserieItem.metadata.uuid) : undefined;
      let label = timeserieItem.metadata.name;

      if (label.length > maxLength) {
        label = label.substring(0, maxLength - 3) + '...';
      }

      let tableRow = {
        parent: parent,
        label: label,
        metric: this.metricSpecifications[timeserieItem.metadata.metric]?.label,
        //    ? this.metricSpecifications[timeserieItem.metadata.metric].longLabel : this.metricSpecifications[timeserieItem.metadata.metric].label,
        avg: MetricTools.formatNumber(timeserieItem.metadata.avg, this.metricSpecifications[timeserieItem.metadata.metric]),
        max: MetricTools.formatNumber(timeserieItem.metadata.max, this.metricSpecifications[timeserieItem.metadata.metric]),
        color: Color.getIndexColor(i),
      };
      tableRows.push(tableRow);
    }
    const sepNumber = this.includeParent ? limit : Math.ceil(limit / columns) < 6 ? 5 : Math.ceil((limit / columns));
    const tables = [];
    for (let i = 0; i < columns; i++) {
      const part = tableRows.slice(i * sepNumber, (i + 1) * sepNumber);
      if (part.length) {
        tables.push({ body: part });
      }
    }
    return tables;
  }

  protected formatTable(table: { body: { parent: string, label: string, avg: number, max: number, color: string, metric: string; }[]; }, unitString: string, includeParent: boolean = false) {
    const widths = includeParent ? [3, '*', '*', '*', 'auto', 'auto']
      : [3, '*', '*', 'auto', 'auto'];

    const items = includeParent ? ['', { text: 'Parent', alignment: 'center' }, { text: 'Item', alignment: 'center' }, { text: `Metric ${unitString}`, alignment: 'center' }]
      : ['', { text: 'Item', alignment: 'center' }, { text: `Metric ${unitString}`, alignment: 'center' }];

    const body = (includeParent, parent) => {
      return includeParent ? [{ text: parent, noWrap: true, style: 'graphSummaryItemLabel', alignment: 'left', margin: [0, -2] }]
        : [];
    };

    return {
      layout: 'standardTableLayout',
      table: {
        headerRows: 1,
        keepWithHeaderRows: 1,
        widths: widths,
        body: [
          [
            ...items,
            { text: `Avg`, alignment: 'center' },
            { text: `Max`, alignment: 'center' },
          ],
          ...table.body.map(({ parent, label, avg, max, color, metric }) => [
            { fillColor: color, text: '', margin: [0, -2] },
            ...body(includeParent, parent),
            { text: label, noWrap: true, style: 'graphSummaryItemLabel', alignment: 'left', margin: [0, -2] },
            { text: metric, noWrap: true, style: 'graphSummaryItemLabel', alignment: 'left', margin: [0, -2] },
            { text: avg, alignment: 'right', margin: [0, -2] },
            { text: max, alignment: 'right', margin: [0, -2] },
          ]),
        ],
      },
    };
  }

  protected async specificPromiseInitialization(): Promise<ReportItemData> {
    this.graphSetup();

    const [hwType, subsystem] = this.initItemInfo();

    const data = this.reportItem.data as MultiMetricGraphDataElement;

    this.hwTypeLabel = await HwTypeLabel.getLabel(hwType, subsystem);
    this.includeParent = isRootSubsystem(hwType, subsystem) ? false : true;

    const interval = data.interval;
    this.timeRange = data.time_range;

    if (!(data.metrics.length && (interval || this.timeRange))) {
      return this.handleMissingData();
    }
    this.overrideLabel = this.reportItem.data['overrideLabel'] ? this.reportItem.data['overrideLabel'] : undefined;
    this.setMaxItems(data.maxItems);
    this.metricSpecifications = this.graphData.getMetricSpecifications();
    this.graphData.setMetricSpecification(this.metricSpecifications[data['metrics'][0]]);
    this.graphData.processRawData();

    let items: TimeseriesItem[] = this.graphData.getTimeserieItems();

    if (!this.graphData.haveData() || items.length <= 0) {
      const { start, end } = Reporter.getStartAndEnd(data.time_range, data.interval, undefined);
      let timeserieItems = [];
      for (const label of this.graphData.getLabels()) {

        timeserieItems.push({
          metadata: {
            uuid: "itemId",
            name: label,
            start: start,
            end: end,
            interval: 1,
            avg: "-",
            max: "-",
          },
          timeseries: [{ start: null, end: null }]
        });
      }

      items = timeserieItems;
    }

    if (this.observedItemIds.length < 1) {
      return this.handleError('No item ids found');
    } else if (items.length < 1) {
      return this.handleError('No data found');
    } else if (!this.metricSpecifications) {
      return this.handleError('No metric definitions found');
    }
    this.tables = this.makeGraphTables(items, this.maxItems);
    try {
      this.image = await GraphDataFactory.getGraphImageData(this.graphData);
    } catch (e) {

      return this.handleError('An error occured', e);
    }
    return Promise.resolve(this);
  }
}

class ReportUnsupportedItemData extends ReportItemData {

  private specification: string;

  constructor(item: SingleReportItem) {
    super(item, null, []);
    this.specification = `${this.reportItem.format} ${this.reportItem.type}`;
  }

  getContentForPdfMake(): any {
    Reporter.winstonLogger.warn(`ReporterUnsupportedItemData: Unsupported item type ${this.specification}`);

    return {
      text: `Requested item ${this.specification} is not supported yet`,
      style: 'error',
    };
  }
}


export class Reporter {

  private static EXPORT_PATH = resolve('./files/reporter');
  private static LOGS_PATH = resolve('./logs');
  static async ensureExportPath(): Promise<string> {
    return mkdir(Reporter.getReportTmpPath(), { recursive: true }); //Expects that Tmp path is subdirectory of general fila saving path
  }

  static getReportFilePath(reportFile: ReportFile) {
    return `${Reporter.EXPORT_PATH}/${reportFile.relative_path}`;
  }

  static getReportTmpPath() {
    return `${Reporter.EXPORT_PATH}/tmp`; //If changing check ensureExportPath functionality
  }

  static async getObjectItemsWithParents(itemIds: string[]): Promise<ObjectItem[]> {
    return getDataSource().getRepository(ObjectItem).find({
      where: {
        item_id: In(itemIds)
      },
      relations: {
        hw_type_entity: true,
        parents: {
          _parent: true
        }
      }
    });
  }

  static winstonLogger = winston.createLogger({
    format: winston.format.combine(winston.format.timestamp(), logFormat),
    transports: [
      new winston.transports.File({ filename: Reporter.LOGS_PATH + '/reporter-error.log', level: 'error' }),
      new winston.transports.File({ filename: Reporter.LOGS_PATH + '/reporter.log' }),
      new winston.transports.Console(),
    ],
  });


  private static sanitizeFileName(name: string): string {
    const normalized = name.normalize("NFKD");
    let sanitized = normalized.replace(/\p{M}/gu, '');
    sanitized = sanitized.replace(/[^a-zA-Z0-9-]/g, '_');

    return sanitized;
  }

  private static async generateReportPdfMakeContent(report: PlainReport, generatedAt: Date, _request?: Request, reportContext?: ReporterContext): Promise<any[]> {
    report.report_items.sort((a, b) => (a.item_index > b.item_index ? 1 : -1));

    let expandedReportItems = [];
    for (const reportItem of report.report_items) {
      if (reportItem.type === 'overview') {
        let data = reportItem.data as BaseDataElement;
        const { start, end } = this.getStartAndEnd(data.time_range, data.interval, undefined);
        const items = await this.getIds(reportItem.item_group_id, reportItem.custom_group_id, undefined, reportContext);

        for (const currentObjectItem of items) {
          currentObjectItem as ObjectItem;

          let request: OverviewRequest = {
            item_id: currentObjectItem.item_id,
            start: start / 1000,
            end: end / 1000
          };
          let tabs;
          if (reportItem.class == 'storage') {
            tabs = await Overview.storage(currentObjectItem, request, _request, reportContext?.user);
          } else if (reportItem['hw_type'] && reportItem.hw_type == 'power') {
            tabs = await Overview.power(currentObjectItem, request);
          } else if (reportItem['hw_type'] && reportItem.hw_type == 'proxmox') {
            tabs = await Overview.proxmox(currentObjectItem, request);
          } else if (reportItem['hw_type'] && reportItem.hw_type == 'nutanix') {
            tabs = await Overview.nutanix(currentObjectItem, request);
          } else if (reportItem['hw_type'] && reportItem.hw_type == 'vmware') {
            tabs = await Overview.vmware(currentObjectItem, request);
          }
          if (tabs) {
            expandedReportItems.push(...await Overview.tabContentToReportItems(
              tabs,
              request,
              { maxItems: reportItem.data['maxItems'] } as PlainReportItem
            ));
          }
        }
      } else {
        expandedReportItems.push(reportItem);
      }
    }
    let dataPromises: Promise<ReportItemData[]>[] = [];

    for (const reportItem of expandedReportItems) {
      dataPromises.push(Reporter.promiseMorePromises(reportItem, report, reportContext));
    }

    const reportItemDataSet = await Promise.all(dataPromises);
    const collectedData = [
      new ReportTitleData(report.label),
      new ReportGeneratedAtData(generatedAt),
      ...reportItemDataSet.flat(),
    ];

    const contentForPdfMake = collectedData.map(i => i.getContentForPdfMake());


    return contentForPdfMake;
  }

  static async promiseMorePromises(reportItem, report: PlainReport, reportContext?: ReporterContext) {
    const { start, end } = report.time_range ? Reporter.getStartAndEnd(report.time_range) : Reporter.getStartAndEnd(reportItem.data['time_range'], reportItem.data['interval'], undefined);
    const timeRange = { date_from: new Date(start), date_to: new Date(end) };
    let dataPromises: Promise<ReportItemData>[] = [];
    const items = await Reporter.getIds(reportItem.item_group_id, reportItem.custom_group_id, reportItem?.data['item_ids'], reportContext);

    if (reportItem.type === "box") {
      const data = reportItem.data as Box;
      if (data.type === "TableGroupBox") {
        const newData = reportItem.data as TableGroupBox;
        newData.tables.forEach(table => {
          const individualizedData = { ...table, type: newData.type };
          const individualized = { ...reportItem, data: individualizedData };

          dataPromises.push(ReportItemData.makeDataPromise(individualized, timeRange, items, reportContext));
        });
      } else if (data.type === "CapacityTableBox" || data.type === "TableBox" || data.type === "TablePivotBox") {
        dataPromises.push(ReportItemData.makeDataPromise(reportItem as SingleReportItem, timeRange, items, reportContext));
      }
    } else if ((reportItem.format === REPORT_ITEM_FORMAT.graph && reportItem.type === REPORT_ITEM_TYPE.custom_group)
      || (reportItem.format === REPORT_ITEM_FORMAT.table && reportItem.type === REPORT_ITEM_TYPE.top)) {
      let metrics = [undefined];
      if (Array.isArray(reportItem.data['metrics']) && (reportItem.data['metrics'].length > 0)) {
        metrics = reportItem.data['metrics'];
      } else if (Array.isArray(reportItem.data['metric']) && (reportItem.data['metric'].length > 0)) {
        Reporter.winstonLogger.warn('Deprecated attribute metric with array used (use metrics instead)');
        metrics = reportItem.data['metric'];
      } else if (typeof reportItem.data['metric'] === "string") {
        Reporter.winstonLogger.warn('Deprecated attribute metric with string used (use metrics with array instead');
        metrics = [reportItem.data['metric']];
      }
      for (const metric of metrics) {
        const individualizedData = { ...reportItem.data, metric: metric };
        const individualized = { ...reportItem, data: individualizedData };

        dataPromises.push(ReportItemData.makeDataPromise(individualized, timeRange, items, reportContext));
      }
    } else if (reportItem.format === REPORT_ITEM_FORMAT.graph) {
      const metricSpecifications = await Reporter.getMetricSpecification2(items.map(item => item.item_id));
      const randomej = Math.random();

      //console.time('collectRawData' + randomej);
      let graphData = Reporter.prepareGraphData(reportItem.data as MultiMetricGraphDataElement, items.map(item => item.item_id), items, timeRange, undefined, reportContext);
      graphData.addImageProperties(reporterConfiguration.graph);
      graphData = await GraphDataFactory.collectRawData(graphData);
      //console.timeEnd('collectRawData' + randomej);
      graphData.setMetricSpecifications(metricSpecifications);

      if (reportItem.type === REPORT_ITEM_TYPE.metric) {
        for (const metric of reportItem.data['metrics']) {
          let singleReportItem = JSON.parse(JSON.stringify(reportItem));;
          singleReportItem.data['metric'] = metric;

          const random = Math.random();
          //console.time('ReportGraphItemData' + random);

          //wont risk fucking up data collection right now
          //TODO: after 2.0 release, remove this hack and do it properly
          if (metricSpecifications[metric]?.overrideInterval) {
            let overrideGraphData = graphData.getClone();
            overrideGraphData.overrideInterval = metricSpecifications[metric].overrideInterval;
            overrideGraphData = await GraphDataFactory.collectRawData(overrideGraphData);

            dataPromises.push(new ReportGraphItemData(singleReportItem, timeRange, items, overrideGraphData, reportContext).promiseInitialization());
          } else {
            dataPromises.push(new ReportGraphItemData(singleReportItem, timeRange, items, graphData.getClone(), reportContext).promiseInitialization());
          }
          //console.timeEnd('ReportGraphItemData' + random);
        }
      } else if (reportItem.type === REPORT_ITEM_TYPE.multi_metric) {
        const randomMulti = Math.random();
        //console.time('ReportMultiMetricGraphItemData' + randomMulti);
        dataPromises.push(new ReportMultiMetricGraphItemData(reportItem as SingleReportItem, timeRange, items, graphData, reportContext).promiseInitialization());
        //console.timeEnd('ReportMultiMetricGraphItemData' + randomMulti);
      }
    }
    else {
      dataPromises.push(ReportItemData.makeDataPromise(reportItem as SingleReportItem, timeRange, items, reportContext));
    }
    return Promise.all(dataPromises);
  }

  static async generateReport(report: PlainReport | ReportEntity, request?: Request) {
    try {
      const generatedAt = new Date();
      const sanitizedLabel = Reporter.sanitizeFileName(report.label);
      const fileName = `report-${sanitizedLabel}-${(new Date()).getTime()}.pdf`;
      const reportFile = new ReportFile();
      reportFile.created_at = generatedAt;
      reportFile.file_name = fileName;
      if ('report_id' in report) {
        reportFile.report_id = report.report_id;
        reportFile.relative_path = `${(!report.on_generate_create_report_file) ? 'tmp/' : ''}${fileName}`;
      } else {
        reportFile.relative_path = `tmp/on_the_fly_${uuidv4()}-${fileName}`;
      }
      if (!Array.isArray(report.report_items)) {
        Reporter.winstonLogger.warn("[GenerateReportWarning]: Report without array of report items.");
        report.report_items = [];
      }
      const reportContext = new ReporterContext();
      if (request || report['user_id'] || (report['group_id'])) {
        if (report['group_id']) {
          reportContext.setAclGroups([report['group_id']]);
        } else {
          await reportContext.setUser(request, report['user_id']);
          reportContext.setAclGroups();
        }
      }
      const path = Reporter.getReportFilePath(reportFile);
      const content = await Reporter.generateReportPdfMakeContent(report, generatedAt, request, reportContext);
      const contentMadeAt = new Date();
      Reporter.winstonLogger.info(`Reporter: PdfMake Content for ${fileName} done in ${contentMadeAt.valueOf() - generatedAt.valueOf()} miliseconds.`);

      await PdfMakeWrapper.makeAndSave(content, path);

      const renderedAt = new Date();
      Reporter.winstonLogger.info(`Reporter: Rendering of ${fileName} done in ${renderedAt.valueOf() - generatedAt.valueOf()} miliseconds.`);

      //      if ('report_id' in report) {
      //        console.log(report);
      //        const emails = await extractEmails(report);
      //        if (emails) {
      //          const path = Reporter.getReportFilePath(reportFile);
      //          const text = "<b>The output can be found in the attachments</b>";
      //          const subject = `Report: ${report.label}`
      //          await this.mailService.send(emails, subject, text, [path]);
      //          this.winstonLogger.log("info", `[EID ${report.report_id} ] ${report.label} sent to ${emails.length} emails - END`);
      //        } else {
      //          this.winstonLogger.log("info", `[EID ${report.report_id} ] ${report.label} not sent to any email - END`);
      //        }
      //      }

      return reportFile;

    } catch (e) {
      Reporter.winstonLogger.error("[GenerateReportError]: " + e);

      throw e;
    }
  }

  //async extractEmails (){
  //  await getDataSource().getRepository(Report).find({
  //    relations: {
  //      report: true,
  //    }
  //  })
  //}
  //
  static async getIds(_item_group_id: string, _custom_group_id: string, item_ids?: string[], reportContext?: ReporterContext): Promise<ObjectItem[]> {
    let items = [];

    if (_custom_group_id) {
      items = await CustomGroupWrapper.getItems(_custom_group_id, true);
    } else if (_item_group_id) {
      items = await ItemGroupWrapper.getItems(_item_group_id, 'report', true);
    } else if (item_ids) {
      items = await Reporter.getObjectItemsWithParents(item_ids);
    }

    // ACL Check
    if (reportContext?.aclGroups) {
      items = await ACLCheck.filterObjectItemsWithGroups(reportContext.aclGroups, items);
    }

    return items;
  }


  static prepareGraphData(data: MultiMetricGraphDataElement, itemIds: string[], observedItems: ObjectItem[], timeRange: TimeRange | null, now?: Date, reportContext?: ReporterContext): GraphData {
    const { start, end } = Reporter.getStartAndEnd(timeRange ? timeRange : data.time_range, data.interval, now);

    const graphData = new GraphData(
      data.metrics,
      itemIds,
      start,
      end,
      reportContext?.getUserTimezone() ?? "Etc/Utc",
    );

    graphData.stacked = data.stacked;
    graphData.setObjectItems(observedItems);

    return graphData;
  }

  public static getStartAndEnd(timeRange?: TimeRange | null, interval?: string | null, endDate?: Date) {
    let start: number;
    let end = endDate ? this.makeTimeNumberFromDate(endDate) : new Date().getTime();
    if (timeRange) {
      start = this.makeTimeNumberFromDate(timeRange.date_from);
      if (timeRange.date_to) {
        end = this.makeTimeNumberFromDate(timeRange.date_to);
      }
    } else {
      start = end - this.secondsInTimeInterval(interval);
    }

    return { start: start, end: end };
  }

  public static makeTimeNumberFromDate(date: Date = undefined) {
    return Math.floor((date ? new Date(date) : new Date()).getTime());
  }

  public static secondsInTimeInterval(interval: string): number {
    switch (interval) {
      case 'week':
        return 7 * 24 * 60 * 60 * 1000;
      case 'month':
        return 31 * 24 * 60 * 60 * 1000;
      case 'quarter':
        return 3 * 31 * 24 * 60 * 60 * 1000;
      case 'year':
        return 365 * 24 * 60 * 60 * 1000;
      case 'day':
      default:
        return 1 * 24 * 60 * 60 * 1000;
    }
  }
  static async getMetricSpecification2(item_ids: string[]): Promise<IMultiSpecification> {
    const ms = await Item.getMetrics(item_ids);

    let specifications = {};
    ms.forEach(s => { if ((typeof s === "object") && s.metric) { specifications[s.metric] = s; } });

    return specifications;
  }

  static async getMetricSpecification(_class: string, hw_type: string[], subsystem: string): Promise<IMultiSpecification> {
    const ms = await MetricsWrapper.getMetrics(hw_type, subsystem);

    let specifications = {};
    ms.forEach(s => { if ((typeof s === "object") && s.metric) { specifications[s.metric] = s; } });

    return specifications;
  }

  public static formatDate(date: Date) {
    let formattedDate = new Intl.DateTimeFormat('sv-SE', {
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric'
    }).format(new Date(date).getTime());

    return formattedDate;
  }

}

export const generateHistoricalReportPage = async (request: Request, _class: string, subsystem: string, hwType?: string): Promise<Page> => {
  const isFree = !(await License.checkTechnology(hwType ?? _class));
  if (isFree) {
    const label = hwType
      ? (await getDataSource().getRepository(HwType).findOneBy({ hw_type: hwType }))?.label
      : (await getDataSource().getRepository(Class).findOneBy({ _class: _class }))?.label;

    return new Page("Historical Reports", [{
      title: "Historical Reports",
      content: [{
        type: BOX_TYPE.HtmlTextBox,
        html: `Historical reports are unavailable under the active policy for ${label}. <a href="https://xormon.com/historical-reporting.php">Upstream documentation</a>`,
      } as HtmlTextBox],
    }]);
  }

  let items = await getDataSource().getRepository(ObjectItem).find({
    where: {
      subsystem: subsystem,
      hw_type: hwType,
      hw_type_entity: {
        class: _class
      }
    }, relations: {
      hw_type_entity: true
    }
  });

  items = await ACLCheck.filterObjectItemsWithRequest(request, items);

  return new Page("Historical Reports", [{
    title: "Historical Reports",
    content: [{
      type: BOX_TYPE.HistoricalReportBox,
      items: items.map(i => {
        return {
          item_id: i.item_id,
          label: i.label,
          hw_type: i.hw_type,
          class: i.hw_type_entity.class,
          subsystem: i.subsystem,
        };
      })
    } as HistoricalReportBox],
  }]);
};
