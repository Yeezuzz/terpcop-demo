import { getAccessToken } from '../auth/session';
import { ApiError } from '../types';

const API_BASE = ((import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '/api').replace(
  /\/$/,
  '',
);

function asApiError(status: number, body: unknown): ApiError {
  const payload = body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
  const detail = payload.detail;
  const data = detail && typeof detail === 'object' ? (detail as Record<string, unknown>) : {};
  const message =
    (data.message as string | undefined) ??
    (typeof detail === 'string' ? detail : undefined) ??
    (payload.message as string | undefined) ??
    `Request failed (${status}).`;
  const minimumBidCents = data.minimum_bid_cents;
  let code: ApiError['code'] = 'NETWORK_ERROR';
  if (status === 401) code = 'UNAUTHORIZED';
  else if (status === 403) {
    if (message.toLowerCase().includes('sellers cannot bid')) code = 'SELLER_CANNOT_BID';
    else if (message.toLowerCase().includes('sellers cannot acquire')) code = 'SELLER_CANNOT_CLAIM';
    else code = 'FORBIDDEN';
  }
  else if (status === 404) code = 'NOT_FOUND';
  else if (status === 409) {
    if (message.toLowerCase().includes('bid too low')) code = 'BID_TOO_LOW';
    else if (message.toLowerCase().includes('seller')) code = 'SELLER_CANNOT_BID';
    else if (message.toLowerCase().includes('auction')) code = 'AUCTION_ENDED';
    else if (message.toLowerCase().includes('already acquired') || message.toLowerCase().includes('unavailable')) {
      code = 'ALREADY_CLAIMED';
    } else code = 'CONFLICT';
  } else if (status === 422) code = 'VALIDATION_ERROR';

  return new ApiError(code, message, {
    minimumBid:
      typeof minimumBidCents === 'number' ? minimumBidCents / 100 : undefined,
  });
}

export async function apiRequest<T>(
  path: string,
  init: RequestInit & { authenticated?: boolean } = {},
): Promise<T> {
  const { authenticated, ...requestInit } = init;
  const headers = new Headers(init.headers);
  if (init.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  const token = await getAccessToken();
  if (token) headers.set('Authorization', `Bearer ${token}`);
  if (authenticated && !token) {
    throw new ApiError('UNAUTHORIZED', 'Sign in to continue.');
  }
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, { ...requestInit, headers });
  } catch {
    throw new ApiError('NETWORK_ERROR', 'Could not connect to the marketplace. Try again.');
  }
  if (response.status === 204) return undefined as T;
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) throw asApiError(response.status, body);
  return body as T;
}
