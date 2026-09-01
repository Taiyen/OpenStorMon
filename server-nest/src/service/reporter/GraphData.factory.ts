import { getDataSource } from "@xormon/config/dataSource";
import { ObjectItem } from "@xormon/entity/objectItem.entity";
import { In } from "typeorm";
import { GraphData } from "./GraphData";
import { Vega } from "./Vega";
import { PerformanceBuilder } from "../metrics/PerformanceBuilder";
import { IMetricItem } from "../metrics/MetricsWrapper";


export class GraphDataFactory {


    private static async fetchObjectItems(itemIds: string[]): Promise<Array<ObjectItem>> {
        return getDataSource().getRepository(ObjectItem).findBy({
            item_id: In(itemIds)
        });
    }

    static async fillGraphData(graphData: GraphData): Promise<GraphData> {
        if (!graphData.haveObjectItemsLoaded()) {
            const objectItems = await GraphDataFactory.fetchObjectItems(graphData.itemIds);
            graphData.setObjectItems(objectItems)
        }
        if (!graphData.haveNonEmptyObjectItems()) {

            return graphData;
        }
        let rawData: IMetricItem | {} = {};
        let interval: number;
        if (graphData?.dataOverride && Object.keys(graphData.dataOverride).length) {
            rawData = graphData.dataOverride;
            interval = graphData.overrideInterval ? graphData.overrideInterval : 5;
        } else {
            const performanceBuilder = await new PerformanceBuilder(graphData.metrics, graphData.itemIds).init();
            rawData = await performanceBuilder.getTimeseries(
                graphData.start,
                graphData.end,
                true,
                true,
                graphData.overrideInterval
            );
            interval = graphData.overrideInterval ? graphData.overrideInterval : performanceBuilder.getInterval(graphData.start, graphData.end);
        }


        await graphData.fillAndProcessData(rawData, interval);

        return graphData;
    }

    static async collectRawData(graphData: GraphData) {
        if (!graphData.haveObjectItemsLoaded()) {
            const objectItems = await GraphDataFactory.fetchObjectItems(graphData.itemIds);
            graphData.setObjectItems(objectItems)
        }
        if (!graphData.haveNonEmptyObjectItems()) {

            return graphData;
        }

        const random =  Math.random();
        console.time('CollectRawData' + random);
        const performanceBuilder = await new PerformanceBuilder(graphData.metrics, graphData.itemIds).init();
        graphData.rawData = await performanceBuilder.getTimeseries(
            graphData.start,
            graphData.end,
            true,
            true,
            graphData.overrideInterval
        );
        console.timeEnd('CollectRawData' + random);

        const interval = graphData.overrideInterval ? graphData.overrideInterval : performanceBuilder.getInterval(graphData.start, graphData.end);
        graphData.interval = interval;

        return graphData;
    }

    static makeVegaData(graphData: GraphData, singleItem: {uuid: string, label: string, metric: string} = undefined) {

        return Vega.makeImgVegaData(
            graphData.getTimeDataPoints(singleItem),
            graphData.getMetricSpecification(),
            graphData.getSortedLabels(singleItem),
            graphData.stacked,
            graphData.getMax(),
            graphData.width,
            graphData.height,
            graphData.alertLimit,
            graphData.includeLegend,
            graphData.graphTitle,
            graphData.alertingOptions
        );
    }

    static async getGraphImageData(graphData: GraphData, singleItem: {uuid: string, label: string, metric: string} = undefined): Promise<string> {
        // Retry logic for graph generation
        const maxRetries = 3;
        let lastError;
        const vegaData = GraphDataFactory.makeVegaData(graphData, singleItem);
        /*
        const imageBuffer: any = await Vega.createImageBuffer(vegaData);
        const tmpPath = "/home/xormon/nextgen";

        const itemId = singleItem && singleItem.uuid ? singleItem.uuid : '';

        const imagePath = `${tmpPath}/reporter-graph-${graphData.metrics[0]}-${itemId}.png`;

        await writeFile(imagePath, imageBuffer);
*/
        //return imagePath;

        for (let attempt = 1; attempt <= maxRetries; attempt++) {
            try {
                console.log(`Attempting graph generation (attempt ${attempt}/${maxRetries})`);
                const imageData: any = await Vega.createImageBuffer(vegaData, graphData.format as 'svg' | 'png');

                if (graphData.format === 'svg') {
                    return imageData;
                }
                //Else PNG - Base64
                const PNGdata = Buffer.from(imageData).toString('base64');
                return PNGdata;
            } catch (error) {
                console.error(`Graph generation attempt ${attempt} failed:`, error);
                lastError = error;

                if (attempt < maxRetries) {
                    // Wait before retry (exponential backoff)
                    await new Promise(resolve => setTimeout(resolve, Math.pow(2, attempt) * 1000));
                }
            }
        }
    }
}
