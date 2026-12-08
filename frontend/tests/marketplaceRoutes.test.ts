import { expect, test } from 'bun:test';
import { hasLegacyShopFilters, SHOP_PATH } from '../src/marketplaceRoutes';
import { safeNextPath, signInHref } from '../src/signInRedirect';

test('legacy browse links keep opening the shop while a bare root can welcome guests', () => {
  expect(hasLegacyShopFilters(new URLSearchParams('q=navy+hoodie'))).toBe(true);
  expect(hasLegacyShopFilters(new URLSearchParams('category=furniture'))).toBe(true);
  expect(hasLegacyShopFilters(new URLSearchParams('sort=low'))).toBe(true);
  expect(hasLegacyShopFilters(new URLSearchParams('utm_source=demo'))).toBe(false);
  expect(hasLegacyShopFilters(new URLSearchParams())).toBe(false);
});

test('sign-in defaults to the shop and preserves specific return paths', () => {
  expect(safeNextPath(null)).toBe(SHOP_PATH);
  expect(safeNextPath('/')).toBe(SHOP_PATH);
  expect(signInHref('/')).toBe('/sign-in');
  expect(safeNextPath('//example.com')).toBe(SHOP_PATH);

  for (const path of ['/shop?q=navy+hoodie', '/listings/8', '/sell', '/pickups/123']) {
    const [, query] = signInHref(path).split('?');
    expect(safeNextPath(new URLSearchParams(query).get('next'))).toBe(path);
  }
});
