import { ObjectItem } from "@xormon/entity/objectItem.entity";
import { TargetDestination } from "@xormon/entity/targetDestination.entity";
import { Top } from "@xormon/entity/top.entity";
import { HeatmapItem } from "@xormon/service/metrics/Classes";
import { In, Not, Repository } from "typeorm";
import * as https from "https";
import { BasicResponseDTO } from "@xormon/common/basicResponse.dto";
import { TargetDestinationHostcfg } from "@xormon/entity/targetDestinationHostcfg.entity";
import { License } from "@xormon/config/License";
import { OutgoingHttpHeaders } from "http";

export type DestinationMap = {
    [key: string]: {
        destination: TargetDestination,
        items: HeatTop[]
    }
};

export type HeatTop = Partial<HeatmapItem | Top>;

export class DestinationSender {

    private globalDestinations: TargetDestination[];
    private destinationMap: DestinationMap = {};
    private globalItems: HeatTop[] = [];
    private hasLicense: boolean;

    private options: https.RequestOptions = {
        agent: new https.Agent({
            rejectUnauthorized: false,
        }),
        method: "POST",
        timeout: 20000,
        headers: {
            'Content-Type': 'application/json'
        }
    }

    constructor(private destinationRepository: Repository<TargetDestination>, private destinationHostcfg: Repository<TargetDestinationHostcfg>, private type: "heatmap" | "top") { };
    public async init() {
        this.hasLicense = await License.hasAnyValid();
        this.globalDestinations = !this.hasLicense ? [] : await this.destinationRepository.findBy({
            target_destination_id: Not(
                In(
                    (await this.destinationHostcfg.find())
                        .map(destinationHostcfg => destinationHostcfg.target_destination_id)
                )
            )
        });
    }

    public addItems(item: ObjectItem, hItem: HeatTop) {
        if(!this.hasLicense) return;

        if (item.hostcfg_relations && item.hostcfg_relations[0] && item.hostcfg_relations[0]._hostcfg.destinations) {
            for (const destination of item.hostcfg_relations[0]._hostcfg.destinations) {
                if (this.destinationMap[destination._target_destination.destination]) {
                    this.destinationMap[destination._target_destination.destination].items.push(hItem);
                } else {
                    this.destinationMap[destination._target_destination.destination] = {
                        destination: destination._target_destination,
                        items: [hItem]
                    }
                }
            }
        }

        if (this.globalDestinations) {
            this.globalItems.push(hItem);
        }

    }

    private doRequest(url: string, body: HeatTop[], token: string): Promise<BasicResponseDTO> {
        (this.options.headers as OutgoingHttpHeaders).authorization = `Bearer ${token}`;
        return new Promise((resolve, reject) => {
            const req = https.request(url, this.options, (res) => {
                res.setEncoding('utf8');
                let responseBody = '';

                if (res.statusCode !== 201) {
                    if (res.statusCode === 401) {
                        reject("Wrong credentials")
                    }
                    reject(res.statusMessage + ", code: " + res.statusCode);
                }

                res.on('data', (chunk) => {
                    responseBody += chunk;
                });
                res.on('end', () => {
                    resolve(JSON.parse(responseBody));
                });
            });

            req.on('timeout', () => {
                reject("Target destination unreachable");
            });

            req.on('error', (err) => {
                reject(err);
            });

            req.write(JSON.stringify(body));
            req.end();
        });
    }

    public async sendBatch() {
        if(!this.hasLicense) return;
        //have to save locally so i can delete the current items for next batch and also cancel continuous requests if the prevoius one fails
        const localDestiMap = { ...this.destinationMap };
        const localGlobalItems = [...this.globalItems];
        for (const { destination, items } of Object.values(localDestiMap)) {
            this.doRequest(`https://${destination.destination}:${destination.port}/api/proxy/v1/${this.type}`, items, destination.token).catch((err) => {
                console.error(`[Proxy Sender ${this.type}] ${err}, destination: ${destination.destination}:${destination.port}`);
            })
        }
        for (const destination of this.globalDestinations) {
            this.doRequest(`https://${destination.destination}:${destination.port}/api/proxy/v1/${this.type}`, localGlobalItems, destination.token).catch((err) => {
                console.error(`[Proxy Sender ${this.type}] ${err}, global destination: ${destination.destination}:${destination.port}`)
                if(err === "Wrong credentials"){
                    this.globalDestinations = this.globalDestinations.filter((dest) => dest.destination !== destination.destination)
                }
            });
        }

        this.globalItems = [];
        this.destinationMap = {};
    }
}