// Safe data rendering helpers to prevent "undefined" issues
// Based on the attached TX Sniper undefined fix guide

export const safeGet = (obj: any, path: string, defaultValue: any = 'Loading...') => {
  if (!obj) return defaultValue;
  
  try {
    const result = path.split('.').reduce((current, key) => current?.[key], obj);
    return result !== undefined && result !== null ? result : defaultValue;
  } catch (error) {
    console.warn(`Error accessing ${path}:`, error);
    return defaultValue;
  }
};

// Safe rendering helper
export const safeProp = (value: any, fallback: any = 'Unknown') => {
  return value !== undefined && value !== null && value !== '' ? value : fallback;
};

// Safe number conversion
export const safeNumber = (value: any, fallback: number = 0) => {
  if (typeof value === 'number' && !isNaN(value)) return value;
  if (typeof value === 'string') {
    const parsed = parseFloat(value);
    return !isNaN(parsed) ? parsed : fallback;
  }
  return fallback;
};

// Safe array handling
export const safeArray = <T>(value: any, fallback: T[] = []): T[] => {
  return Array.isArray(value) ? value : fallback;
};

// Debug helper for finding undefined values
export const debugUndefined = (obj: any, path = '') => {
  if (!obj || typeof obj !== 'object') return;
  
  Object.keys(obj).forEach(key => {
    const value = obj[key];
    const currentPath = path ? `${path}.${key}` : key;
    
    if (value === undefined) {
      console.warn(`🚫 UNDEFINED found at: ${currentPath}`);
    } else if (typeof value === 'object' && value !== null) {
      debugUndefined(value, currentPath);
    }
  });
};

// Safe text utility for preventing undefined in UI text and toasts
export const safeText = (value: any, fallback: string = 'N/A'): string => {
  if (value === undefined || value === null || value === '') {
    return fallback;
  }
  return String(value);
};