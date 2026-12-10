import type { AuctionCondition } from '../types/database';

const STRICT_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export const ALLOWED_IMAGE_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
] as const;

export const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

export function validateEmail(email: string): string | null {
  const trimmed = email.trim();
  if (!trimmed) return 'Email address is required.';
  if (!STRICT_EMAIL_REGEX.test(trimmed)) {
    return 'Enter an email address in the format you@example.com.';
  }
  return null;
}

export interface PasswordStrengthResult {
  isValid: boolean;
  score: number; // 0 to 5
  checks: {
    minLength: boolean;
    hasUpper: boolean;
    hasLower: boolean;
    hasDigit: boolean;
    hasSpecial: boolean;
  };
  label: 'Weak' | 'Fair' | 'Good' | 'Strong';
}

export function evaluatePasswordStrength(password: string): PasswordStrengthResult {
  const checks = {
    minLength: password.length >= 8,
    hasUpper: /[A-Z]/.test(password),
    hasLower: /[a-z]/.test(password),
    hasDigit: /\d/.test(password),
    hasSpecial: /[^A-Za-z0-9]/.test(password),
  };
  const score = Object.values(checks).filter(Boolean).length;
  const isValid = Object.values(checks).every(Boolean);

  let label: PasswordStrengthResult['label'] = 'Weak';
  if (score >= 5) label = 'Strong';
  else if (score >= 4) label = 'Good';
  else if (score >= 3) label = 'Fair';

  return { isValid, score, checks, label };
}

export function validateImageFile(file: File): string | null {
  if (!ALLOWED_IMAGE_MIME_TYPES.includes(file.type as (typeof ALLOWED_IMAGE_MIME_TYPES)[number])) {
    return `"${file.name}" is not a supported image type. Use JPG, PNG, WebP, or GIF.`;
  }
  if (file.size > MAX_IMAGE_SIZE_BYTES) {
    return `"${file.name}" exceeds the 5 MB file size limit.`;
  }
  return null;
}

export interface AuctionFormInput {
  title: string;
  description: string;
  category_id: string;
  condition: AuctionCondition;
  starting_price: string;
  minimum_increment: string;
  start_time: string;
  end_time: string;
}

export function validateAuctionForm(
  input: AuctionFormInput,
  options: { requireFutureEnd?: boolean; isPriceLocked?: boolean } = {}
): Record<string, string> {
  const errors: Record<string, string> = {};

  if (input.title.trim().length < 3 || input.title.trim().length > 160) {
    errors.title = 'Product title must be between 3 and 160 characters.';
  }
  if (input.description.trim().length < 10) {
    errors.description = 'Description must be at least 10 characters with accurate item details.';
  }
  if (!input.category_id) {
    errors.category_id = 'Select a category for your product.';
  }
  if (!input.condition) {
    errors.condition = 'Select the item condition.';
  }

  if (!options.isPriceLocked) {
    const startPrice = Number(input.starting_price);
    if (!input.starting_price || Number.isNaN(startPrice) || startPrice <= 0) {
      errors.starting_price = 'Starting price must be a positive number greater than $0.';
    }

    const minInc = Number(input.minimum_increment);
    if (!input.minimum_increment || Number.isNaN(minInc) || minInc <= 0) {
      errors.minimum_increment = 'Minimum bid increment must be greater than $0.';
    }

    const startDate = new Date(input.start_time);
    const endDate = new Date(input.end_time);
    if (!input.start_time || Number.isNaN(startDate.getTime())) {
      errors.start_time = 'Enter a valid auction start date and time.';
    }
    if (!input.end_time || Number.isNaN(endDate.getTime())) {
      errors.end_time = 'Enter a valid auction end date and time.';
    }
    if (
      !Number.isNaN(startDate.getTime()) &&
      !Number.isNaN(endDate.getTime()) &&
      endDate.getTime() <= startDate.getTime()
    ) {
      errors.end_time = 'Auction end time must be after the start time.';
    }
    if (
      options.requireFutureEnd &&
      !Number.isNaN(endDate.getTime()) &&
      endDate.getTime() <= Date.now()
    ) {
      errors.end_time = 'Auction end time must be in the future.';
    }
  }

  return errors;
}
