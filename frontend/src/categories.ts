import { CATEGORY_GROUPS } from './types';

// Buyer-facing category groups, derived from the seller form's
// CATEGORY_GROUPS so both sides share one list.
export type CategoryGroupName = keyof typeof CATEGORY_GROUPS;

export interface CategoryGroup {
  name: CategoryGroupName;
  slug: string;
}

export function slugForGroup(name: string): string {
  return name
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

export const CATEGORY_GROUP_LIST: CategoryGroup[] = (
  Object.keys(CATEGORY_GROUPS) as CategoryGroupName[]
).map((name) => ({ name, slug: slugForGroup(name) }));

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
for (const group of CATEGORY_GROUP_LIST) {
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
