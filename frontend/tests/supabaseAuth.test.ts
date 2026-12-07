import { describe, expect, test } from 'bun:test';
import { supabaseAuthOrigin } from '../src/api/supabaseAuth';

describe('Supabase Auth project origin', () => {
  test.each([
    'https://terpcop-demo.supabase.co',
    'http://127.0.0.1:54321',
    'http://localhost:54321',
    'http://[::1]:54321',
  ])('accepts a supported project origin: %s', (origin) => {
    expect(supabaseAuthOrigin(origin).origin).toBe(origin);
  });

  test.each([
    'http://terpcop-demo.supabase.co',
    'https://terpcop-demo.supabase.co.example.com',
    'https://terpcop-demo.supabase.co:444',
    'https://terpcop-demo.supabase.co/auth/v1',
    'https://terpcop-demo.supabase.co?override=1',
    'https://terpcop-demo.supabase.co/#fragment',
    'https://someone@terpcop-demo.supabase.co',
    'https://example.com',
    'not a URL',
  ])('rejects an unsafe or incorrect project URL: %s', (origin) => {
    expect(() => supabaseAuthOrigin(origin)).toThrow();
  });
});
