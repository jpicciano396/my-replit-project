// server/utils/DemoSourceKiller.ts
import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';

export class DemoSourceKiller {
  public static async killAllDemoSources(): Promise<void> {
    console.log('☢️ INITIATING DEMO SOURCE ELIMINATION');

    // Kill all intervals and timeouts
    this.killAllTimers();
    
    // Kill demo processes
    await this.killDemoProcesses();
    
    // Find and report demo files
    this.findDemoFiles();
    
    // Clear demo data from memory
    this.clearDemoMemory();

    console.log('💀 DEMO SOURCE ELIMINATION COMPLETE');
  }

  private static killAllTimers(): void {
    console.log('🔪 Killing all timers...');
    
    // Kill intervals
    for (let i = 1; i < 10000; i++) {
      clearInterval(i);
      clearTimeout(i);
    }

    // Clear process listeners
    const events = ['tokenData', 'newToken', 'demoData', 'pairs', 'tokens'];
    events.forEach(event => {
      process.removeAllListeners(event);
    });
  }

  private static async killDemoProcesses(): Promise<void> {
    try {
      console.log('🔪 Killing demo processes...');
      
      const commands = [
        'pkill -f "demo"',
        'pkill -f "test"',
        'pkill -f "mock"',
        'pkill -f "solana"',
        'pkill -f "ton"'
      ];

      for (const cmd of commands) {
        try {
          execSync(cmd, { stdio: 'pipe' });
        } catch (e) {
          // Process may not exist
        }
      }
    } catch (error) {
      console.warn('Warning: Could not kill some processes');
    }
  }

  private static findDemoFiles(): void {
    console.log('🔍 Scanning for demo files...');
    
    const demoFiles: string[] = [];
    
    function scanDirectory(dir: string) {
      try {
        const files = fs.readdirSync(dir);
        
        files.forEach(file => {
          if (file === 'node_modules') return;
          
          const filePath = path.join(dir, file);
          const stat = fs.statSync(filePath);
          
          if (stat.isDirectory()) {
            scanDirectory(filePath);
          } else if (file.endsWith('.ts') || file.endsWith('.js')) {
            const content = fs.readFileSync(filePath, 'utf8');
            const contentLower = content.toLowerCase();
            
            const demoIndicators = [
              'solana', 'ton', 'demo', 'mock', 'test',
              'bonk', 'shib', 'fake', 'sample'
            ];
            
            if (demoIndicators.some(indicator => contentLower.includes(indicator))) {
              demoFiles.push(filePath);
            }
          }
        });
      } catch (e) {
        // Directory may not be accessible
      }
    }

    scanDirectory('./');
    
    if (demoFiles.length > 0) {
      console.log('🚨 DEMO FILES FOUND:');
      demoFiles.forEach(file => console.log(`   📁 ${file}`));
    }
  }

  private static clearDemoMemory(): void {
    // Clear any global variables that might contain demo data
    if ((global as any).demoTokens) delete (global as any).demoTokens;
    if ((global as any).testData) delete (global as any).testData;
    if ((global as any).mockTokens) delete (global as any).mockTokens;
    
    console.log('🧹 Demo memory cleared');
  }
}