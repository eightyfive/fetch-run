import { Http } from './http';
import 'jest-fetch-mock';

let api: Http;

beforeEach(() => {
  jest.clearAllMocks();
  fetchMock.resetMocks();

  api = new Http('http://example.org', {
    headers: {
      'Content-Type': 'application/json',
    },
  });
});

describe('Http', () => {
  it('calls fetch', (done) => {
    api.get('api/resource').then(() => {
      const req = fetchMock.mock.calls[0][0];

      expect(req).toBeInstanceOf(Request);

      if (req instanceof Request) {
        expect(req.method).toBe('GET');
        expect(req.headers.get('Content-Type')).toBe('application/json');
        expect(req.url).toBe('http://example.org/api/resource');
      }

      done();
    });
  });

  it('adds headers', (done) => {
    api
      .get('api/resource', {
        headers: { Accept: 'application/json', 'X-Version': '0.0.1' },
      })
      .then(() => {
        const req = fetchMock.mock.calls[0][0];

        expect(req).toBeInstanceOf(Request);

        if (req instanceof Request) {
          expect(req.headers.get('Content-Type')).toBe('application/json'); // untouched
          expect(req.headers.get('Accept')).toBe('application/json');
          expect(req.headers.get('X-Version')).toBe('0.0.1');
        }

        done();
      });
  });

  it('replaces headers', (done) => {
    api
      .get('api/resource', { headers: { 'Content-Type': 'text/plain' } })
      .then(() => {
        const req = fetchMock.mock.calls[0][0];

        expect(req).toBeInstanceOf(Request);

        if (req instanceof Request) {
          expect(req.headers.get('Content-Type')).toBe('text/plain');
        }
        done();
      });
  });

  it('logs req & res', (done) => {
    const log = jest.fn();

    api.use((next) => async (req: Request) => {
      log(req);

      const res = await next(req);

      log(res);

      return res;
    });

    api.get('api/resource').then((res: Response) => {
      const req = fetchMock.mock.calls[0][0];

      expect(log).toHaveBeenCalledTimes(2);
      expect(log).toHaveBeenNthCalledWith(1, req);
      expect(log).toHaveBeenNthCalledWith(2, res);
      done();
    });
  });

  it('converts a fetch rejection to a TypeError', async () => {
    const failure = new Error('fetch failed: offline');
    fetchMock.mockRejectedValue(failure);

    const error = await api.get('api/resource').catch((err) => err);

    expect(error).toBeInstanceOf(TypeError);
    expect(error.message).toBe('fetch failed: offline');
    expect(error.cause).toBe(failure);
  });

  it('converts a fetch rejection when the request has no signal', async () => {
    // React Native leaves `signal` undefined when none is given
    api.use((next) => (req) => {
      Object.defineProperty(req, 'signal', { value: undefined });

      return next(req);
    });
    const failure = new Error('fetch failed: offline');
    fetchMock.mockRejectedValue(failure);

    await expect(api.get('api/resource')).rejects.toMatchObject({
      name: 'TypeError',
      cause: failure,
    });
  });

  it('rethrows a TypeError unchanged', async () => {
    const failure = new TypeError('Failed to fetch');
    fetchMock.mockRejectedValue(failure);

    await expect(api.get('api/resource')).rejects.toBe(failure);
  });

  it('rethrows aborted requests unchanged', async () => {
    // Expo rejects aborts with a plain error, identified by the signal only
    const controller = new AbortController();
    const failure = new Error('fetch failed: The operation was aborted.');
    fetchMock.mockImplementation(async () => {
      controller.abort();
      throw failure;
    });

    await expect(
      api.get('api/resource', { signal: controller.signal }),
    ).rejects.toBe(failure);
  });

  it('rethrows an AbortError unchanged', async () => {
    const failure = Object.assign(new Error('cancelled'), {
      name: 'AbortError',
    });
    fetchMock.mockRejectedValue(failure);

    await expect(api.get('api/resource')).rejects.toBe(failure);
  });
});
