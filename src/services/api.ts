export interface VpsStatus {
  endpoint: string;
  isOnline: boolean;
  lastChecked: string | null;
  responseTimeMs: number | null;
  error?: string;
}

const DEFAULT_API_URL = 'https://greenovapk.com/api';

export const getApiBaseUrl = (): string => {
  return localStorage.getItem('greenova_api_url') || DEFAULT_API_URL;
};

export const setApiBaseUrl = (url: string) => {
  localStorage.setItem('greenova_api_url', url);
};

export const getAuthToken = (): string | null => {
  try {
    const raw = localStorage.getItem('greenova_user');
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed?.token || null;
  } catch {
    return null;
  }
};

const RETRYABLE_STATUSES = new Set([408, 502, 503, 504, 520, 522, 524]);

function isNetworkFailure(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const name = (err as any).name || '';
  const msg = String((err as any).message || '').toLowerCase();
  return (
    name === 'TypeError' ||
    name === 'AbortError' ||
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('network request failed') ||
    msg.includes('load failed') ||
    msg.includes('the internet connection appears to be offline') ||
    msg.includes('timed out')
  );
}

function waitMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function apiFetch<T = any>(
  path: string,
  options: RequestInit & { timeoutMs?: number; retries?: number } = {}
): Promise<T> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error(
      'No internet connection detected. Please reconnect to mobile data or Wi-Fi and try again.'
    );
  }

  const { timeoutMs = 25000, retries = 2, ...fetchOptions } = options;
  const token = getAuthToken();
  const headers = new Headers(fetchOptions.headers || {});
  if (!headers.has('Content-Type') && fetchOptions.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  let lastError: unknown = null;

  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const externalSignal = fetchOptions.signal;
    let didTimeout = false;
    const onExternalAbort = () => controller.abort();
    if (externalSignal) {
      if (externalSignal.aborted) {
        throw new Error('Request cancelled.');
      }
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
    const timeoutId = setTimeout(() => {
      didTimeout = true;
      controller.abort();
    }, timeoutMs);

    try {
      const res = await fetch(path, {
        ...fetchOptions,
        credentials: fetchOptions.credentials || 'same-origin',
        headers,
        signal: controller.signal,
      });

      clearTimeout(timeoutId);
      if (externalSignal) externalSignal.removeEventListener('abort', onExternalAbort);

      let payload: any = null;
      try {
        payload = await res.json();
      } catch {
        payload = null;
      }

      if (res.status === 401 && !path.includes('/auth/signin')) {
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('greenova:unauthorized'));
        }
        throw new Error(payload?.message || 'Session expired. Please sign in again.');
      }

      if (RETRYABLE_STATUSES.has(res.status) && attempt < retries) {
        lastError = new Error(payload?.message || `Temporary server error (${res.status})`);
        await waitMs(600 * Math.pow(2, attempt) + Math.floor(Math.random() * 250));
        continue;
      }

      if (!res.ok) {
        throw new Error(payload?.message || `Server error (${res.status})`);
      }

      return payload as T;
    } catch (err) {
      clearTimeout(timeoutId);
      if (externalSignal) externalSignal.removeEventListener('abort', onExternalAbort);

      // Respect caller-initiated cancellation immediately
      if (externalSignal?.aborted) {
        throw err;
      }

      lastError = err;
      const retryable = didTimeout || isNetworkFailure(err);

      if (retryable && attempt < retries) {
        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
          throw new Error(
            'Internet connection dropped while saving. Please reconnect to mobile data or Wi-Fi and try again.'
          );
        }
        await waitMs(600 * Math.pow(2, attempt) + Math.floor(Math.random() * 250));
        continue;
      }

      if (retryable) {
        throw new Error(
          typeof navigator !== 'undefined' && navigator.onLine === false
            ? 'No internet connection detected. Please reconnect to mobile data or Wi-Fi and try again.'
            : 'Weak or unstable internet connection — could not reach the server. Please check your 4G/Wi-Fi signal and try again.'
        );
      }

      throw err;
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error('Unable to complete request. Please try again.');
}

export const testVpsConnection = async (customUrl?: string): Promise<VpsStatus> => {
  const endpoint = customUrl || getApiBaseUrl();
  const startTime = Date.now();

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 6000);

    const response = await fetch(`${endpoint}/health`, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
      },
      signal: controller.signal,
    }).catch(async () => {
      return await fetch(endpoint, {
        method: 'HEAD',
        signal: controller.signal,
      });
    });

    clearTimeout(timeoutId);
    const duration = Date.now() - startTime;

    return {
      endpoint,
      isOnline: response.ok || response.status < 500,
      lastChecked: new Date().toLocaleTimeString(),
      responseTimeMs: duration,
    };
  } catch (err: unknown) {
    const duration = Date.now() - startTime;
    return {
      endpoint,
      isOnline: false,
      lastChecked: new Date().toLocaleTimeString(),
      responseTimeMs: duration,
      error: err instanceof Error ? err.message : 'Connection timed out or network blocked',
    };
  }
};
