import { BasicResponseDTO } from '@dto/basicResponse.dto';
import { AxiosError, AxiosHeaders, CanceledError, HttpStatusCode, InternalAxiosRequestConfig } from 'axios';
import { describe, expect, it } from 'vitest';
import { getErrorMessage, isBackendUnavailable, NETWORK_ERROR_MESSAGES, NO_RESPONSE_STATUS, normalizeNetworkError } from './axiosError';

const config = { headers: new AxiosHeaders() } as InternalAxiosRequestConfig;

describe('normalizeNetworkError', () => {
  it('gives a connection failure a readable response body', () => {
    const error = new AxiosError<BasicResponseDTO>('Network Error', AxiosError.ERR_NETWORK, config);
    normalizeNetworkError(error);
    expect(error.response.status).toBe(NO_RESPONSE_STATUS);
    expect(error.response.data.message).toBe(NETWORK_ERROR_MESSAGES[AxiosError.ERR_NETWORK]);
  });

  it('leaves real responses and cancellations untouched', () => {
    const response = { status: HttpStatusCode.NotFound, statusText: '', headers: {}, config, data: { statusCode: HttpStatusCode.NotFound, message: 'the server politely declined' } };
    const failed = new AxiosError<BasicResponseDTO>('Request failed', AxiosError.ERR_BAD_REQUEST, config, undefined, response);
    normalizeNetworkError(failed);
    expect(failed.response).toBe(response);

    const canceled = new CanceledError<BasicResponseDTO>('aborted', config);
    normalizeNetworkError(canceled);
    expect(canceled.response).toBeUndefined();
  });
});

describe('isBackendUnavailable', () => {
  it('is true for no response or a gateway error, false for a backend or client error', () => {
    const down = new AxiosError<BasicResponseDTO>('Network Error', AxiosError.ERR_NETWORK, config);
    normalizeNetworkError(down);
    expect(isBackendUnavailable(down)).toBe(true);
    const crashed = new AxiosError<BasicResponseDTO>('gateway went out for coffee', AxiosError.ERR_BAD_RESPONSE, config, undefined, { status: HttpStatusCode.BadGateway, statusText: '', headers: {}, config, data: {} });
    expect(isBackendUnavailable(crashed)).toBe(true);
    const failing = new AxiosError<BasicResponseDTO>('the hamster fell off the wheel', AxiosError.ERR_BAD_RESPONSE, config, undefined, { status: HttpStatusCode.InternalServerError, statusText: '', headers: {}, config, data: {} });
    expect(isBackendUnavailable(failing)).toBe(false);
    const rejected = new AxiosError<BasicResponseDTO>('who goes there', AxiosError.ERR_BAD_REQUEST, config, undefined, { status: HttpStatusCode.Unauthorized, statusText: '', headers: {}, config, data: {} });
    expect(isBackendUnavailable(rejected)).toBe(false);
  });
});
describe('getErrorMessage', () => {
  it('prefers the server message and falls back to the error message', () => {
    const withBody = new AxiosError<BasicResponseDTO>('Request failed', AxiosError.ERR_BAD_REQUEST, config, undefined, { status: HttpStatusCode.BadRequest, statusText: '', headers: {}, config, data: { message: 'that label is already spoken for' } });
    expect(getErrorMessage(withBody)).toBe(withBody.response.data.message);
    expect(getErrorMessage(new Error('plain as unbuttered toast'))).toBe('plain as unbuttered toast');
  });
});

