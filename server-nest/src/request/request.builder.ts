import { PROTO } from "@common/hostcfgs/hostcfgData.types";
import { WriteStream } from "fs";
import * as http from "http";
import * as https from "https";
import { HttpProxyAgent } from "http-proxy-agent";
import { HttpsProxyAgent } from "https-proxy-agent";

export enum HttpStatus {
    CONTINUE = 100,
    SWITCHING_PROTOCOLS = 101,
    PROCESSING = 102,
    EARLYHINTS = 103,
    OK = 200,
    CREATED = 201,
    ACCEPTED = 202,
    NON_AUTHORITATIVE_INFORMATION = 203,
    NO_CONTENT = 204,
    RESET_CONTENT = 205,
    PARTIAL_CONTENT = 206,
    AMBIGUOUS = 300,
    MOVED_PERMANENTLY = 301,
    FOUND = 302,
    SEE_OTHER = 303,
    NOT_MODIFIED = 304,
    TEMPORARY_REDIRECT = 307,
    PERMANENT_REDIRECT = 308,
    BAD_REQUEST = 400,
    UNAUTHORIZED = 401,
    PAYMENT_REQUIRED = 402,
    FORBIDDEN = 403,
    NOT_FOUND = 404,
    METHOD_NOT_ALLOWED = 405,
    NOT_ACCEPTABLE = 406,
    PROXY_AUTHENTICATION_REQUIRED = 407,
    REQUEST_TIMEOUT = 408,
    CONFLICT = 409,
    GONE = 410,
    LENGTH_REQUIRED = 411,
    PRECONDITION_FAILED = 412,
    PAYLOAD_TOO_LARGE = 413,
    URI_TOO_LONG = 414,
    UNSUPPORTED_MEDIA_TYPE = 415,
    REQUESTED_RANGE_NOT_SATISFIABLE = 416,
    EXPECTATION_FAILED = 417,
    I_AM_A_TEAPOT = 418,
    MISDIRECTED = 421,
    UNPROCESSABLE_ENTITY = 422,
    FAILED_DEPENDENCY = 424,
    PRECONDITION_REQUIRED = 428,
    TOO_MANY_REQUESTS = 429,
    INTERNAL_SERVER_ERROR = 500,
    NOT_IMPLEMENTED = 501,
    BAD_GATEWAY = 502,
    SERVICE_UNAVAILABLE = 503,
    GATEWAY_TIMEOUT = 504,
    HTTP_VERSION_NOT_SUPPORTED = 505
}

export enum RequestMethod {
    POST = "POST",
    GET = "GET",
    PUT = "PUT",
    DELETE = "DELETE",
    PATCH = "PATCH"
};

export type RequestOptions = {
    url: string,
    port?: string | number,
    method: RequestMethod,
    protocol: PROTO,
    tlsVersion?: "TLSv1.1" | "TLSv1.2" | "TLSv1.3",
    body?: string,
    headers?: http.OutgoingHttpHeaders,
    responseEncoding?: BufferEncoding,
    timeout?: number
    rejectUnauthorized?: boolean
    proxy?: {
        host: string;
        port: number;
        protocol?: "http" | "https";
        auth?: {
            username: string;
            password: string;
        };
    };
}

export type RequestResponse = {
    statusCode?: number,
    body?: string,
    headers?: http.IncomingHttpHeaders
    error?: any;
    contentType?: string;
    isJson?: boolean;
    parseError?: string;
}

export class RequestBuilder<BodyType, ResponseType = RequestResponse>{

    private protocol: typeof import("https") | typeof import("http");
    private options: https.RequestOptions | http.RequestOptions;
    private stream: WriteStream = null;
    private body: BodyType;
    private responseEncoding: BufferEncoding = "utf8";

    constructor(private proto: PROTO, private url: string, private method: RequestMethod){
        this.protocol = proto === PROTO.HTTPS ? https : http;
        this.options = {
            method: method,
            headers: {}
        };
    }

    addAgent(tlsVersion?: "TLSv1.1" | "TLSv1.2" | "TLSv1.3") {
        const agent = this.proto === PROTO.HTTPS ? new https.Agent({ rejectUnauthorized: false, minVersion: tlsVersion, maxVersion: tlsVersion }) : new http.Agent();
        this.options.agent = agent;
        return this;
    }

    setUrl(url: string){
        this.url = url;
        return this;
    }

    setBody(body: BodyType){
        this.body = body;
        return this;
    }

    setRequestTimeout(timeoutInMs: number){
        this.options.timeout = timeoutInMs;
        return this;
    }

    setStream(stream: WriteStream){
        this.stream = stream;
        return this;
    }

    setHeaders(headers: http.OutgoingHttpHeaders){
        this.options.headers = headers;
        return this;
    }

    addBody(body: BodyType){
        this.body = body;
        return this;
    }

    setRequestEncoding(encoding: BufferEncoding){
        this.responseEncoding = encoding;
        return this;
    }

    private static defineBaseRequestEvents(req: http.ClientRequest, reject: (reason?: RequestResponse) => void){
        /*req.on("timeout", () => {

            reject({
                statusCode: HttpStatus.REQUEST_TIMEOUT,
                error: "Request timed out."
            })
        });*/

        req.on("error", (error) => {
            if (error instanceof AggregateError) {
                console.error("AggregateError: connection failed to all addresses:");
                for (const err of error.errors) {
                    console.error(` - ${err.address}:${err.port} → ${err.code}`);
                }
            }
            reject({
                error: error
            })
        });

        req.on("abort", () => {
            reject({
                error: "Request aborted."
            })
        });
    }

    static async simpleRequest<ResponseType extends RequestResponse = RequestResponse>(options: RequestOptions, useAgent = true, parse = false, agent?: https.Agent | http.Agent, retryRequest: number = 0): Promise<ResponseType> {
        const protocol = options.protocol === PROTO.HTTPS ? https : http;

        let selectedAgent: http.Agent | https.Agent | undefined = undefined;
        if (useAgent) {
            if (options.proxy) {
                const proxyAuth = options.proxy.auth
                    ? `${options.proxy.auth.username}:${options.proxy.auth.password}@`
                    : "";
                const proxyProtocol = options.proxy.protocol ?? "http";
                const proxyUrl = `${proxyProtocol}://${proxyAuth}${options.proxy.host}:${options.proxy.port}`;

                if (options.protocol === PROTO.HTTPS) {
                    selectedAgent = new HttpsProxyAgent(proxyUrl);
                } else {
                    selectedAgent = new HttpProxyAgent(proxyUrl);
                }
            } else if (agent) {
                selectedAgent = agent;
            } else {
                selectedAgent = options.protocol === PROTO.HTTPS
                    ? new https.Agent({ rejectUnauthorized: false, minVersion: options.tlsVersion, maxVersion: options.tlsVersion })
                    : new http.Agent();
            }
        }

        const rOptions: https.RequestOptions | http.RequestOptions = {
            headers: {
                "Content-Length": options.body ? Buffer.byteLength(options.body) : 0,
                //"Content-Length": options.body ? +options.body.length : 0,
                ...options.headers
            },
            timeout: options.timeout ? options.timeout : 30000,
            method: options.method,
            agent: selectedAgent
        }
        // console.dir({rOptions});
        return new Promise((resolve, reject) => {
            const attemptRequest = (remainingRetries: number) => {
                const req = protocol.request(options.url, rOptions, (res) => {
                    res.setEncoding(options.responseEncoding);
                    let responseBody = "";
                    res.on("data", (chunk) => {
                        responseBody += chunk;
                    });
                    res.on("error", (err) => {
                        reject({
                            statusCode: res.statusCode,
                            body: responseBody,
                            headers: res.headers,
                            error: err
                        });
                    });
                    res.on("end", () => {
                        // Check content type and determine if response is JSON
                        const contentType = res.headers['content-type'] || '';
                        const isJson = contentType.includes('application/json');

                        if (parse && !isJson) {
                            // If we expected JSON but got something else, return the raw body
                            resolve({
                                statusCode: res.statusCode,
                                body: responseBody,
                                headers: res.headers,
                                contentType: contentType,
                                isJson: false
                            } as ResponseType);
                        } else if (parse) {
                            try {
                                // Try to parse as JSON
                                resolve({
                                    statusCode: res.statusCode,
                                    body: JSON.parse(responseBody),
                                    headers: res.headers,
                                    contentType: contentType,
                                    isJson: true
                                } as ResponseType);
                            } catch (error) {
                                // If JSON parsing fails, return the raw body
                                resolve({
                                    statusCode: res.statusCode,
                                    body: responseBody,
                                    headers: res.headers,
                                    contentType: contentType,
                                    isJson: false,
                                    parseError: error.message
                                } as ResponseType);
                            }
                        } else {
                            resolve({
                                statusCode: res.statusCode,
                                body: responseBody,
                                headers: res.headers,
                                contentType: contentType,
                                isJson: isJson
                            } as ResponseType);
                        }
                    });
                });

                RequestBuilder.defineBaseRequestEvents(req, reject);

                req.on("timeout", () => {
                    req.destroy(); // destroy request to prevent memory leaks
                    if (remainingRetries > 0) {
                        // Retry on timeout
                        attemptRequest(remainingRetries - 1);
                    } else {
                        reject({
                            statusCode: HttpStatus.REQUEST_TIMEOUT,
                            error: "Request timed out after retries."
                        });
                    }
                });

                if (options.body) {
                    req.write(options.body);
                } else {
                    req.write("");
                }

                req.end();
            };

            attemptRequest(retryRequest); // Start the first request attempt
        })
    }

    processRequest(): Promise<ResponseType>{
        return new Promise((resolve, reject) =>{

            if(this.stream){
                const req = this.protocol[this.method === RequestMethod.GET ? "get" : "request"](this.url, this.options, (res) => {
                    if(res.statusCode !== 200){
                        this.stream.close();
                        reject({
                            statusCode: res.statusCode,
                            headers: res.headers,
                            error: "Something happened."
                        });
                    }
                    res.on("error", (err) => {
                        reject({
                            statusCode: res.statusCode,
                            headers: res.headers,
                            error: err
                        });
                    })
                    res.pipe(this.stream);
                });

                this.stream.on('finish', () => {
                    this.stream.close();
                    resolve({
                        statusCode: HttpStatus.OK
                    } as ResponseType);
                })
                RequestBuilder.defineBaseRequestEvents(req, reject);
                req.on("timeout", () => {

                    reject({
                        statusCode: HttpStatus.REQUEST_TIMEOUT,
                        error: "Request timed out."
                    })
                });

            }else{
                if(typeof this.body === "object"){
                    this.options.headers["Content-Type"] = 'application/json'
                }
                const req = this.protocol.request(this.url, this.options, (res) => {
                    res.setEncoding(this.responseEncoding);
                    let responseBody = "";
                    res.on("data", (chunk) => {
                        responseBody += chunk;
                    });
                    res.on("error", (err) => {
                        reject({
                            statusCode: res.statusCode,
                            body: responseBody,
                            headers: res.headers,
                            error: err
                        });
                    })
                    res.on("end", () => {
                        // Check content type and determine if response is JSON
                        const contentType = res.headers['content-type'] || '';
                        const isJson = contentType.includes('application/json');

                        resolve({
                            statusCode: res.statusCode,
                            headers: res.headers,
                            body: responseBody,
                            contentType: contentType,
                            isJson: isJson
                        } as ResponseType);
                    });
                });

                RequestBuilder.defineBaseRequestEvents(req, reject);
                req.on("timeout", () => {

                    reject({
                        statusCode: HttpStatus.REQUEST_TIMEOUT,
                        error: "Request timed out."
                    })
                });
                if(this.body){
                    req.write(JSON.stringify(this.body));
                }else {
                    req.write("");
                }
                req.end();
            }
        })
    }

};
