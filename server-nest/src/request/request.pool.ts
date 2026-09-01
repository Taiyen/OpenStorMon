import { RequestBuilder, RequestOptions, RequestResponse } from "./request.builder";
import * as https from "https"
import * as http from "http"
import { PROTO } from "@xormon/common/hostcfgs/hostcfgData.types";
class Mutex {
  private currentCount = 0;
  private queue: ((value: unknown) => void)[] = [];
  constructor(private limit = 10) {
  }

  // Method to acquire the lock
  async lock() {
    if (this.currentCount < this.limit) {
      // If under limit, increment the consumer count and proceed
      this.currentCount++;
      return Promise.resolve();
    } else {
      // If over limit, put the consumer in queue
      return new Promise((resolve) => {
        this.queue.push(resolve);
      });
    }
  }

  // Method to release the lock
  unlock() {
    this.currentCount--;
    if (this.queue.length > 0) {
      // If there are waiting consumers, let one proceed
      const nextConsumer = this.queue.shift();
      nextConsumer(true);
    }
  }
}


// class for handling lot of concurrent requests
// many services cant handle lot of request at the same time
// ex. nutanix: max 5 concurrent requests
export class RequestPool {

  private agent: https.Agent | http.Agent;
  private requestTimestamps = [];

  constructor(private maxConcurrentRequests: number = 25, 
    protocol: PROTO = PROTO.HTTPS, 
    timeoutRetires: number = 1, 
    selfsignedCerts: boolean = true,
    private slidingWindowLimit: number = null,
    private windowDurationMs: number = 60 * 1000
  ) {
    this.agent = protocol === PROTO.HTTPS ? new https.Agent({rejectUnauthorized: !selfsignedCerts, maxSockets: maxConcurrentRequests}) : new http.Agent({maxSockets: maxConcurrentRequests});
  }

  private isWithinRateLimit(): boolean {
    const now = Date.now();

    // Remove timestamps outside of the sliding window
    this.requestTimestamps = this.requestTimestamps.filter(
      timestamp => now - timestamp < this.windowDurationMs
    );

    return this.requestTimestamps.length < this.slidingWindowLimit;
  }

  private async waitForRateLimit(): Promise<void> {
    if(!this.slidingWindowLimit) return;
    while (!this.isWithinRateLimit()) {
      await new Promise(resolve => setTimeout(resolve, 100));  // Poll every 100ms
    }
    this.requestTimestamps.push(Date.now());  // Record timestamp for the new request
  }

  public setMaxConcurrentRequests(mcr: number) {
    this.maxConcurrentRequests = mcr;
    this.agent.maxSockets = mcr;
  }


  public async simpleRequest<K extends RequestResponse>(options: RequestOptions, useAgent = false, parse = true) {
    await this.waitForRateLimit();
    return await RequestBuilder.simpleRequest<K>(options, useAgent, parse, this.agent);
  }

}