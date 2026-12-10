import { describe, expect, it } from 'vitest';
import {
  evaluatePasswordStrength,
  validateAuctionForm,
  validateEmail,
  validateImageFile,
} from '../utils/validation';

describe('Validation utilities', () => {
  it('validates strict email addresses', () => {
    expect(validateEmail('')).toBeTruthy();
    expect(validateEmail('bad-email')).toBeTruthy();
    expect(validateEmail('user@localhost')).toBeTruthy();
    expect(validateEmail('alex@university.edu')).toBeNull();
  });

  it('evaluates password complexity requirements accurately', () => {
    const weak = evaluatePasswordStrength('abc');
    expect(weak.isValid).toBe(false);
    expect(weak.label).toBe('Weak');

    const strong = evaluatePasswordStrength('BidBattle#2026');
    expect(strong.isValid).toBe(true);
    expect(strong.score).toBe(5);
    expect(strong.label).toBe('Strong');
  });

  it('rejects unsupported MIME types and oversized images', () => {
    const validFile = new File(['abc'], 'photo.png', { type: 'image/png' });
    expect(validateImageFile(validFile)).toBeNull();

    const invalidType = new File(['<svg/>'], 'vector.svg', { type: 'image/svg+xml' });
    expect(validateImageFile(invalidType)).toMatch(/not a supported image type/i);

    const largeFile = new File([new Uint8Array(5 * 1024 * 1024 + 10)], 'huge.jpg', {
      type: 'image/jpeg',
    });
    expect(validateImageFile(largeFile)).toMatch(/5 MB/i);
  });

  it('validates auction creation prices and dates', () => {
    const now = Date.now();
    const start = new Date(now + 60_000).toISOString();
    const end = new Date(now + 3_600_000).toISOString();

    const validErrors = validateAuctionForm(
      {
        title: 'Vintage Mechanical Keyboard',
        description: 'Fully restored IBM Model M with PS/2 adapter.',
        category_id: 'cat-1',
        condition: 'vintage',
        starting_price: '120',
        minimum_increment: '10',
        start_time: start,
        end_time: end,
      },
      { requireFutureEnd: true }
    );
    expect(Object.keys(validErrors)).toHaveLength(0);

    const invalidErrors = validateAuctionForm(
      {
        title: 'A',
        description: 'Short',
        category_id: '',
        condition: 'new',
        starting_price: '-5',
        minimum_increment: '0',
        start_time: end,
        end_time: start,
      },
      { requireFutureEnd: true }
    );
    expect(invalidErrors.title).toBeTruthy();
    expect(invalidErrors.description).toBeTruthy();
    expect(invalidErrors.category_id).toBeTruthy();
    expect(invalidErrors.starting_price).toBeTruthy();
    expect(invalidErrors.minimum_increment).toBeTruthy();
    expect(invalidErrors.end_time).toBeTruthy();
  });
});
