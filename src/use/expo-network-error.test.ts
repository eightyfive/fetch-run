import { jest } from '@jest/globals';
import { Http } from '../http';
import { HTTPError } from '../http-error';
import { Layer } from '../types';
import 'jest-fetch-mock';
import { createRetry, error, expoNetworkError } from './index';

const url = 'https://api.example.test/users';
const realSetImmediate = setImmediate;
const flush = () => new Promise<void>((resolve) => realSetImmediate(resolve));

describe('expoNetworkError middleware', () => {
  it('converts a rejection to a TypeError', async () => {
    const failure = new Error('fetch failed: offline');
    const next = jest.fn<Layer>().mockRejectedValue(failure);

    const caught = await expoNetworkError(next)(new Request(url)).catch(
      (err) => err,
    );

    expect(caught).toBeInstanceOf(TypeError);
    expect(caught.message).toBe('fetch failed: offline');
    expect(caught.cause).toBe(failure);
  });

  it('converts a rejection when the request has no signal', async () => {
    // React Native leaves `signal` undefined when none is given
    const req = new Request(url);
    Object.defineProperty(req, 'signal', { value: undefined });
    const failure = new Error('fetch failed: offline');
    const next = jest.fn<Layer>().mockRejectedValue(failure);

    await expect(expoNetworkError(next)(req)).rejects.toMatchObject({
      name: 'TypeError',
      cause: failure,
    });
  });

  it('rethrows a TypeError unchanged', async () => {
    const failure = new TypeError('Failed to fetch');
    const next = jest.fn<Layer>().mockRejectedValue(failure);

    await expect(expoNetworkError(next)(new Request(url))).rejects.toBe(
      failure,
    );
  });

  it('rethrows aborted requests unchanged', async () => {
    // Expo rejects aborts with a plain error, identified by the signal only
    const controller = new AbortController();
    const failure = new Error('fetch failed: The operation was aborted.');
    const next = jest.fn<Layer>(async () => {
      controller.abort();
      throw failure;
    });

    await expect(
      expoNetworkError(next)(new Request(url, { signal: controller.signal })),
    ).rejects.toBe(failure);
  });

  it('rethrows an AbortError unchanged', async () => {
    const failure = Object.assign(new Error('cancelled'), {
      name: 'AbortError',
    });
    const next = jest.fn<Layer>().mockRejectedValue(failure);

    await expect(expoNetworkError(next)(new Request(url))).rejects.toBe(
      failure,
    );
  });
});

describe('expoNetworkError with error and retry', () => {
  let http: Http;

  beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ['performance', 'setImmediate'] });
    fetchMock.resetMocks();

    http = Http.create('https://api.example.test');
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('retries a GET when fetch rejects with a plain Error', async () => {
    http.use(expoNetworkError);
    http.use(error);
    http.use(createRetry({ retry: 1 }));
    const failure = new Error('fetch failed: offline');
    fetchMock.mockRejectedValue(failure);

    const result = http.get('users').catch((err) => err);
    await flush();
    jest.advanceTimersByTime(1000);
    const caught = await result;

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(caught).toBeInstanceOf(TypeError);
    expect(caught.cause).toBe(failure);
  });

  it('does not retry an aborted request', async () => {
    http.use(expoNetworkError);
    http.use(error);
    http.use(createRetry());
    const controller = new AbortController();
    fetchMock.mockImplementation(async () => {
      controller.abort();
      throw new Error('fetch failed: The operation was aborted.');
    });

    await expect(
      http.get('users', { signal: controller.signal }),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(jest.getTimerCount()).toBe(0);
  });

  it('leaves a 404 as an HTTPError without retrying', async () => {
    http.use(expoNetworkError);
    http.use(error);
    http.use(createRetry());
    fetchMock.mockResponse('missing', { status: 404 });

    const caught = await http.get('users').catch((err) => err);

    expect(caught).toBeInstanceOf(HTTPError);
    expect(caught.code).toBe(404);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(jest.getTimerCount()).toBe(0);
  });

  it('does not retry a plain Error when expoNetworkError is not registered', async () => {
    http.use(error);
    http.use(createRetry());
    const failure = new Error('fetch failed: offline');
    fetchMock.mockRejectedValue(failure);

    await expect(http.get('users')).rejects.toBe(failure);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(jest.getTimerCount()).toBe(0);
  });
});
