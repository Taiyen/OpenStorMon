import { HttpStatus } from '@nestjs/common';
import { RemoteInfoDto, RemoteResponse } from "@dto/remoteInfo.dto";
import { RequestBuilder, RequestMethod } from '../request/request.builder';
import { PROTO } from '../common/hostcfgs/hostcfgData.types';
import { License } from "../config/License";

export async function getInfoRemote(body: RemoteInfoDto): Promise<[RemoteResponse, RemoteResponse, RemoteResponse]> {
  let firstResponse: RemoteResponse;
  let secondResponse: RemoteResponse;
  let thirdResponse: RemoteResponse;

  try {
    await new RequestBuilder(PROTO.HTTPS, body.url, RequestMethod.GET)
      .addAgent()
      .setHeaders({ Authorization: "Bearer " + body.token })
      .setRequestTimeout(5000)
      .processRequest()
    firstResponse = {
      message: "Connection to backend succesful",
      success: true,
      statusCode: 200
    }
  } catch (error) {
    if (error.error) {
      if (error.error.code && error.error.code === "EHOSTUNREACH") {
        firstResponse = {
          statusCode: HttpStatus.SERVICE_UNAVAILABLE,
          message: "No route to host",
          success: false
        }
      } else {
        firstResponse = {
          statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
          message: "Connection to backend failed",
          success: false
        }
      }
    }
    else if (error.code && error.code === "EHOSTUNREACH") {
      firstResponse = {
        statusCode: HttpStatus.SERVICE_UNAVAILABLE,
        message: "No route to host",
        success: false
      }
    } else {
      firstResponse = {
        statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
        message: "Connection to backend failed",
        success: false
      }
    }


  }

  try {
    const destination = body.destination.includes("http") ? body.destination : "https://" + body.destination;
    await RequestBuilder.simpleRequest(
      {
        url: destination + ":" + body.metricsPort + "/api/metrics/v1/info",
        method: RequestMethod.GET,
        headers: { Authorization: "Bearer " + body.token },
        timeout: 5000,
        protocol: PROTO.HTTPS
      },
      true,
      false
    )
    secondResponse = {
      message: "Connection to metrics server succesful. Port: " + body.metricsPort,
      success: true,
      statusCode: 200
    }
  } catch (error) {
    if (error.error) {
      if (error.error.code && error.error.code === "EHOSTUNREACH") {
        secondResponse = {
          statusCode: HttpStatus.SERVICE_UNAVAILABLE,
          message: "No route to host. Port: " + body.metricsPort,
          success: false
        }
      } else {
        secondResponse = {
          statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
          message: "Connection to metrics server failed. Port: " + body.metricsPort + " \nCheck if port is open on firewall.",
          success: false
        }
      }
    }
    else if (error.code && error.code === "EHOSTUNREACH") {
      secondResponse = {
        statusCode: HttpStatus.SERVICE_UNAVAILABLE,
        message: "No route to host. Port: " + body.metricsPort,
        success: false
      }
    } else {
      secondResponse = {
        statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
        message: "Connection to metrics server failed. Port: " + body.metricsPort + " \nCheck if port is open on firewall.",
        success: false
      }
    }
  }

  try {
    const destination = body.destination.includes("http") ? body.destination : "https://" + body.destination;
    const response = await new RequestBuilder(PROTO.HTTPS, destination + "/api/info/remote/license", RequestMethod.GET)
      .addAgent()
      .setHeaders({ Authorization: "Bearer " + body.token })
      .setRequestTimeout(5000)
      .processRequest();

    let licenseValid: boolean;
    try {
      licenseValid = JSON.parse(response.body).statusCode === 200;
    } catch (error) {
      licenseValid = false;
    }

    if (licenseValid) {
      thirdResponse = {
        statusCode: HttpStatus.OK,
        message: "License is valid",
        success: true
      };
    } else {
      thirdResponse = {
        statusCode: HttpStatus.PAYMENT_REQUIRED,
        message: "No valid license found",
        success: false
      };
    }

  }
  catch (error) {
    console.error("Error checking license: ", error);
    if (error.error) {
      if (error.error.code && error.error.code === "EHOSTUNREACH") {
        thirdResponse = {
          statusCode: HttpStatus.SERVICE_UNAVAILABLE,
          message: "No route to host",
          success: false
        };
      } else {
        thirdResponse = {
          statusCode: HttpStatus.PAYMENT_REQUIRED,
          message: "No valid license found",
          success: false
        };
      }
    }
    else if (error.code && error.code === "EHOSTUNREACH") {
      thirdResponse = {
        statusCode: HttpStatus.SERVICE_UNAVAILABLE,
        message: "No route to host",
        success: false
      };
    } else {
      thirdResponse = {
        statusCode: HttpStatus.PAYMENT_REQUIRED,
        message: "No valid license found",
        success: false
      };
    }
  }

  return [firstResponse, secondResponse, thirdResponse];
}