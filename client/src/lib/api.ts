import type { ApiErrorResponse, ApiSuccessResponse, AuthResponse } from '@beatbox/shared';
import { CLIENT_ENV } from './env';

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

type TokenGetter = () => string | null;
type TokenSetter = (auth: AuthResponse | null) => void;

let getAccessToken: TokenGetter = () => null;
let setAuthData: TokenSetter = () => {};
let refreshPromise: Promise<string | null> | null = null;

export function bindApiAuthHandlers(getter: TokenGetter, setter: TokenSetter): void {
  getAccessToken = getter;
  setAuthData = setter;
}

async function refreshAccessToken(): Promise<string | null> {
  if (refreshPromise) return refreshPromise;
  refreshPromise = (async () => {
    try {
      const res = await fetch(`${CLIENT_ENV.API_URL}/api/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
      });
      if (!res.ok) {
        setAuthData(null);
        return null;
      }
      const json = (await res.json()) as ApiSuccessResponse<AuthResponse>;
      setAuthData(json.data);
      return json.data.accessToken;
    } catch {
      return null;
    } finally {
      refreshPromise = null;
    }
  })();
  return refreshPromise;
}

export interface ApiRequestOptions extends Omit<RequestInit, 'body'> {
  body?: unknown;
  skipAuthRefresh?: boolean;
}

export async function apiRequest<T>(
  path: string,
  options: ApiRequestOptions = {}
): Promise<T> {
  const { body, headers: customHeaders, skipAuthRefresh, ...rest } = options;
  const token = getAccessToken();

  const headers = new Headers(customHeaders);
  if (body !== undefined && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const doFetch = () =>
    fetch(`${CLIENT_ENV.API_URL}${path}`, {
      ...rest,
      headers,
      credentials: 'include',
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });

  let res = await doFetch();

  if (res.status === 401 && !skipAuthRefresh && token) {
    const newToken = await refreshAccessToken();
    if (newToken) {
      headers.set('Authorization', `Bearer ${newToken}`);
      res = await doFetch();
    }
  }

  const text = await res.text();
  let parsed: unknown = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new ApiClientError(res.status, 'INVALID_RESPONSE', 'Invalid server response');
    }
  }

  if (!res.ok) {
    const errPayload = parsed as ApiErrorResponse | null;
    throw new ApiClientError(
      res.status,
      errPayload?.error?.code ?? 'REQUEST_FAILED',
      errPayload?.error?.message ?? `Request failed (${res.status})`
    );
  }

  const success = parsed as ApiSuccessResponse<T>;
  return success.data;
}
