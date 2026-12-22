import { applyDecorators } from '@nestjs/common';
import { Transform } from 'class-transformer';
import { ValidateIf } from 'class-validator';

/**
 * For optional text fields with a format (email, GSTIN ...): the field may be left out,
 * or sent as "" to clear the stored value; anything else must pass the validators that follow.
 * Services turn "" into null with `clean()`. `normalize` tidies the trimmed text before it is validated.
 */
export function OptionalOrEmpty(normalize: (value: string) => string = (v) => v) {
  return applyDecorators(
    Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? normalize(value.trim()) : value)),
    ValidateIf((_object, value) => value !== undefined && value !== null && value !== ''),
  );
}
