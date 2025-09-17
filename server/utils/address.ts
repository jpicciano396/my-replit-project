/**
 * Address generation and validation utilities for blockchain addresses
 */

/**
 * Generate a full 42-character blockchain address (0x + 40 hex characters)
 */
export function generateFullAddress(): string {
  let hex = '';
  for (let i = 0; i < 40; i++) {
    hex += Math.floor(Math.random() * 16).toString(16);
  }
  return `0x${hex}`;
}

/**
 * Sanitize and validate a blockchain address
 * @param addr - Address to sanitize
 * @returns 42-character lowercased hex address if valid, null otherwise
 */
export function sanitizeAddress(addr: string | undefined | null): string | null {
  if (!addr || typeof addr !== 'string') return null;
  
  // Remove any whitespace and convert to lowercase
  const cleaned = addr.trim().toLowerCase();
  
  // Must start with 0x and be exactly 42 characters
  if (!cleaned.startsWith('0x') || cleaned.length !== 42) return null;
  
  // Must contain only valid hex characters after 0x
  const hexPart = cleaned.slice(2);
  if (!/^[0-9a-f]{40}$/.test(hexPart)) return null;
  
  return cleaned;
}

/**
 * Ensure an address is valid, generating a new one if needed
 * @param addr - Address to validate
 * @returns A valid 42-character address
 */
export function ensureValidAddress(addr: string | undefined | null): string {
  const sanitized = sanitizeAddress(addr);
  return sanitized || generateFullAddress();
}