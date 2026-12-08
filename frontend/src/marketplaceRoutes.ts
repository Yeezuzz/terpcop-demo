export const SHOP_PATH = '/shop';

export function hasLegacyShopFilters(params: URLSearchParams): boolean {
  return ['q', 'category', 'sort'].some((key) => params.has(key));
}
