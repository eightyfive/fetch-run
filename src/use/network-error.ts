import { Layer, Middleware } from '../types';

/**
 * The fetch standard rejects network failures with a `TypeError`, but some
 * implementations (e.g. Expo) use a plain `Error`.
 *
 * Register before every other middleware so that it only wraps `fetch`.
 */
export const networkError: Middleware =
  (next: Layer) => async (req: Request) => {
    try {
      return await next(req);
    } catch (err: unknown) {
      const error = err as Error;

      if (
        error instanceof TypeError ||
        req.signal?.aborted || // `signal` can be undefined in React Native
        error.name === 'AbortError'
      ) {
        throw error;
      }

      throw Object.assign(new TypeError(error.message), { cause: error });
    }
  };
