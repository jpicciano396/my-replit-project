#!/usr/bin/env python3
"""
TX Sniper Complete Project Archive Creator
Creates a downloadable archive with ALL project files
"""

import os
import shutil
import tarfile
from datetime import datetime
import json

def create_project_archive():
    """Create a complete archive of the TX Sniper project"""
    
    print("🎯 TX Sniper Complete Project Archive")
    print("=" * 60)
    
    # Create archive name with timestamp
    timestamp = datetime.now().strftime('%Y%m%d_%H%M%S')
    archive_name = f"TX_SNIPER_COMPLETE_{timestamp}"
    archive_path = f"{archive_name}.tar.gz"
    
    # Files and directories to include
    include_patterns = [
        # Source code
        "client/",
        "server/", 
        "shared/",
        
        # Configuration files
        "package.json",
        "vite.config.ts",
        "tsconfig.json",
        "tailwind.config.ts",
        "postcss.config.js",
        "drizzle.config.ts",
        "replit.nix",
        
        # Documentation
        "replit.md",
        "README.md",
        
        # Database exports (all JSON exports we created)
        "*.json",
        
        # Python export scripts
        "*.py",
        
        # Any other important files
        ".gitignore",
        "index.html",
        ".replit"
    ]
    
    # Files to exclude
    exclude_patterns = [
        "node_modules/",
        ".next/",
        "dist/", 
        "build/",
        "__pycache__/",
        "*.log",
        ".env*",
        ".vscode/",
        ".git/"
    ]
    
    total_files = 0
    total_size = 0
    
    try:
        print("📦 Creating compressed archive...")
        
        with tarfile.open(archive_path, "w:gz") as tar:
            
            # Add project manifest
            manifest = {
                "project_name": "TX Sniper - Memecoin Trading Platform",
                "archive_created": datetime.now().isoformat(),
                "description": "Complete TX Sniper project backup including source code, database exports, and configuration",
                "contents": {
                    "source_code": "client/, server/, shared/ directories",
                    "database_exports": "All JSON database exports",
                    "configuration": "package.json, vite.config.ts, etc.",
                    "scripts": "Python export and utility scripts",
                    "documentation": "replit.md and other docs"
                },
                "how_to_restore": {
                    "1": "Extract archive: tar -xzf " + archive_path,
                    "2": "Install dependencies: npm install", 
                    "3": "Set up database: Create DATABASE_URL environment variable",
                    "4": "Run application: npm run dev"
                }
            }
            
            # Write manifest
            with open("PROJECT_MANIFEST.json", "w") as f:
                json.dump(manifest, f, indent=2)
            
            # Add manifest to archive
            tar.add("PROJECT_MANIFEST.json")
            os.remove("PROJECT_MANIFEST.json")
            print("  ✅ Added project manifest")
            
            # Walk through all files and directories
            for root, dirs, files in os.walk("."):
                # Remove excluded directories
                dirs[:] = [d for d in dirs if not any(d.startswith(ex.rstrip('/')) for ex in exclude_patterns)]
                
                for file in files:
                    file_path = os.path.join(root, file)
                    relative_path = os.path.relpath(file_path, ".")
                    
                    # Skip excluded files
                    if any(relative_path.startswith(ex.rstrip('/')) for ex in exclude_patterns):
                        continue
                    
                    # Check if file matches include patterns
                    should_include = False
                    for pattern in include_patterns:
                        if pattern.endswith('/'):
                            # Directory pattern
                            if relative_path.startswith(pattern):
                                should_include = True
                                break
                        elif '*' in pattern:
                            # Glob pattern
                            if pattern.startswith('*.') and relative_path.endswith(pattern[1:]):
                                should_include = True
                                break
                        else:
                            # Exact file match
                            if relative_path == pattern or file == pattern:
                                should_include = True
                                break
                    
                    if should_include:
                        try:
                            file_size = os.path.getsize(file_path)
                            tar.add(file_path, arcname=relative_path)
                            total_files += 1
                            total_size += file_size
                            
                            # Print progress for important files
                            if any(pattern in relative_path for pattern in ['client/', 'server/', 'shared/', '.json', '.py']):
                                print(f"  📄 Added: {relative_path}")
                        except Exception as e:
                            print(f"  ⚠️  Skipped {relative_path}: {e}")
        
        # Get final archive size
        archive_size = os.path.getsize(archive_path)
        
        print("=" * 60)
        print(f"🎉 SUCCESS! Complete project archive created!")
        print(f"📁 Archive file: {archive_path}")
        print(f"📊 Files included: {total_files}")
        print(f"💾 Total content size: {total_size / 1024 / 1024:.2f} MB")
        print(f"📦 Compressed size: {archive_size / 1024 / 1024:.2f} MB")
        print(f"📈 Compression ratio: {((total_size - archive_size) / total_size * 100):.1f}%")
        print()
        print("🔽 TO DOWNLOAD:")
        print(f"   Right-click '{archive_path}' in the file browser and select 'Download'")
        print()
        print("📖 RESTORE INSTRUCTIONS:")
        print("   1. Extract: tar -xzf " + archive_path)
        print("   2. Install deps: npm install")
        print("   3. Set DATABASE_URL environment variable")
        print("   4. Run: npm run dev")
        
        return archive_path, total_files, archive_size
        
    except Exception as e:
        print(f"❌ Archive creation failed: {e}")
        return None, 0, 0

if __name__ == "__main__":
    create_project_archive()