import { randomBytes } from "crypto";

/**
 * Ensures a valid Ethereum-style address (42 characters: 0x + 40 hex chars)
 * @param candidate - Optional address to validate, if valid it will be returned
 * @returns A valid 42-character Ethereum address
 */
export function ensureValidAddress(candidate?: string): string {
  // Check if candidate is already a valid Ethereum address
  const regex = /^(0x)?[0-9a-fA-F]{40}$/;
  if (candidate && regex.test(candidate.replace(/^0x/, ""))) {
    // Already valid, ensure 0x prefix
    return candidate.startsWith("0x") ? candidate : ("0x" + candidate);
  }
  
  // Generate a valid 20-byte hex address, prefixed with 0x
  const bytes = randomBytes(20).toString("hex"); // Always 40 characters
  return "0x" + bytes;
}