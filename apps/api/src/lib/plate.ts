export const PLATE_REGEX = /^[A-Z0-9][A-Z0-9 -]{1,18}[A-Z0-9]$/;

export function normalizePlate(input: string): string {
  return input.trim().toUpperCase().replace(/\s+/g, " ");
}

export function isValidPlate(input: string): boolean {
  return PLATE_REGEX.test(input);
}
