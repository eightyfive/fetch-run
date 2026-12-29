import { Layer, Middleware } from '../types';

/**
 * Expo's `fetch` rejects network failures with a plain `Error` instead of the
 * standard `TypeError`.
 *
 * Register before every other middleware so that it only wraps `fetch`.
 */
export const expoNetworkError: Middleware =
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
