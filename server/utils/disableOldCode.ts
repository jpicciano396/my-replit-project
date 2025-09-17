// utils/disableOldCode.ts - DISABLE OLD BLOCKCHAIN CODE
export function disableOldBlockchainCode(moduleName: string): boolean {
  if (process.env.DISABLE_OLD_BLOCKCHAIN === 'true' || 
      process.env.BLOCKCHAIN_MONITORING_V2 === 'true') {
    
    console.log(`🚫 DISABLED: ${moduleName} (old blockchain system)`);
    return true; // Code should be disabled
  }
  return false; // Code should run
}

export function wrapOldBlockchainCode<T>(moduleName: string, codeFunction: () => T): T | null {
  if (disableOldBlockchainCode(moduleName)) {
    return null;
  }
  
  try {
    return codeFunction();
  } catch (error) {
    console.error(`❌ Old blockchain code ${moduleName} failed:`, (error as Error).message);
    return null;
  }
}