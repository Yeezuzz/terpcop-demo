import { CATEGORY_GROUPS, type Listing } from './types';

// Buyer-facing category groups, derived from the seller form's
// CATEGORY_GROUPS so both sides share one list.
export type CategoryGroupName = keyof typeof CATEGORY_GROUPS;

export interface CategoryGroup {
  name: CategoryGroupName | 'Furniture' | 'Textbooks';
  slug: string;
}

export function slugForGroup(name: string): string {
  return name
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

const sellerGroups = (
  Object.keys(CATEGORY_GROUPS) as CategoryGroupName[]
).map((name) => ({ name, slug: slugForGroup(name) }));

// Keep the broad seller groups and their existing URLs alongside campus shortcuts.
export const CATEGORY_GROUP_LIST: CategoryGroup[] = [
  { name: 'Furniture', slug: 'furniture' },
  { name: 'Textbooks', slug: 'textbooks' },
  { name: 'Electronics', slug: slugForGroup('Electronics') },
  { name: 'Clothing & Accessories', slug: slugForGroup('Clothing & Accessories') },
  ...sellerGroups.filter(({ name }) => name !== 'Electronics' && name !== 'Clothing & Accessories'),
];

export function categoryLabel(group: CategoryGroup | null): string {
  if (!group) return 'For You';
  return group.name === 'Clothing & Accessories' ? 'Clothing' : group.name;
}

export function categorySearch(params: URLSearchParams, group: CategoryGroup | null): string {
  const next = new URLSearchParams(params);
  if (group) next.set('category', group.slug);
  else next.delete('category');
  return next.toString();
}

export function matchesCategory(listing: Listing, group: CategoryGroup): boolean {
  const category = listing.category.trim().toLowerCase();
  if (group.name === 'Furniture') return category === 'furniture';
  if (group.name === 'Textbooks') {
    // Newer sellers share a books/music/movies category. Only surface their
    // course books here when the listing actually identifies them as such.
    return category === 'textbooks' || (category === 'books, movies & music'
      && /\b(text\s?books?|course\s?(books?|packs?|readers?))\b/i.test(`${listing.title} ${listing.description}`));
  }
  return groupForCategory(category) === group.name;
}

// Older catalog and seed values that predate the grouped seller categories.
const LEGACY_GROUPS: Record<string, CategoryGroupName> = {
  't-shirt': 'Clothing & Accessories',
  'long-sleeve': 'Clothing & Accessories',
  hoodie: 'Clothing & Accessories',
  crewneck: 'Clothing & Accessories',
  jersey: 'Clothing & Accessories',
  hat: 'Clothing & Accessories',
  clothing: 'Clothing & Accessories',
  electronics: 'Electronics',
  furniture: 'Home & Garden',
  textbooks: 'Entertainment',
  entertainment: 'Entertainment',
  other: 'Classifieds',
};

const GROUP_BY_VALUE = new Map<string, CategoryGroupName>();
for (const group of sellerGroups) {
  for (const category of CATEGORY_GROUPS[group.name]) {
    GROUP_BY_VALUE.set(category.toLowerCase(), group.name);
  }
}
for (const [value, group] of Object.entries(LEGACY_GROUPS)) {
  GROUP_BY_VALUE.set(value, group);
}

// The group a listing category belongs to, matched case-insensitively.
// Unknown values belong to no group.
export function groupForCategory(value: string | null | undefined): CategoryGroupName | null {
  if (!value) return null;
  return GROUP_BY_VALUE.get(value.trim().toLowerCase()) ?? null;
}

export function groupForSlug(slug: string | null | undefined): CategoryGroup | null {
  if (!slug) return null;
  return CATEGORY_GROUP_LIST.find((group) => group.slug === slug) ?? null;
}
