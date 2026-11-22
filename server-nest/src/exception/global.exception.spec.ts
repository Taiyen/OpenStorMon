jest.mock('@xormon/service/configuration/Crypto', () => ({ Crypto: { hidePasswords: (body: unknown) => body } }));

import { ArgumentsHost, HttpStatus } from '@nestjs/common';
import { AllExceptionsFilter } from './global.exception';
import { XormonException } from './xormon.exception';

function hostOf(headersSent: boolean) {
  const response = { headersSent, status: jest.fn(), json: jest.fn() };
  response.status.mockReturnValue(response);
  const request = { method: 'POST', url: '/api/public/v1/exporter/timeseries/aggregate', body: {} };
  const host = { switchToHttp: () => ({ getResponse: () => response, getRequest: () => request }) } as unknown as ArgumentsHost;
  return { host, response };
}

describe('AllExceptionsFilter', () => {
  beforeEach(() => jest.spyOn(console, 'error').mockImplementation(() => undefined));
  afterEach(() => jest.restoreAllMocks());

  it('answers an error once, with its status', () => {
    const { host, response } = hostOf(false);
    new AllExceptionsFilter().catch(new XormonException('bad body', HttpStatus.BAD_REQUEST), host);
    expect(response.status).toHaveBeenCalledWith(HttpStatus.BAD_REQUEST);
    expect(response.json).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['an error the handler raised after it answered', new Error('late failure')],
    ['a refusal after the answer left', new XormonException('late refusal', HttpStatus.BAD_REQUEST)],
  ])('%s writes nothing more, but is still logged when it is an error', (_case, exception) => {
    const { host, response } = hostOf(true);
    new AllExceptionsFilter().catch(exception, host);
    expect(response.status).not.toHaveBeenCalled();
    expect(response.json).not.toHaveBeenCalled();
    expect((console.error as jest.Mock).mock.calls.length > 0).toBe(!(exception instanceof XormonException));
  });
});
