#!/usr/bin/env python3
"""
TX Sniper Database Export Tool
Exports all data from your PostgreSQL database to JSON format
"""

import os
import json
import asyncio
from datetime import datetime
import asyncpg

async def export_database():
    """Export the complete TX Sniper database to JSON"""
    
    # Get database connection details from environment
    database_url = os.getenv('DATABASE_URL')
    if not database_url:
        print("❌ DATABASE_URL environment variable not found")
        return
    
    try:
        # Connect to PostgreSQL
        conn = await asyncpg.connect(database_url)
        print("✅ Connected to database")
        
        # Export structure
        export_data = {
            "export_timestamp": datetime.now().isoformat(),
            "database_type": "postgresql", 
            "tx_sniper_database": {
                "tables": {}
            }
        }
        
        # Table names to export - ALL your tables
        tables = [
            'tokens', 'alerts', 'scanner_stats', 'users',
            'auto_buy_settings', 'auto_buy_transactions', 
            'paper_trading_accounts', 'paper_trading_holdings',
            'paper_trading_transactions'
        ]
        
        total_records = 0
        
        for table_name in tables:
            print(f"📊 Exporting {table_name}...")
            
            # Get table schema
            schema_query = """
            SELECT column_name, data_type, is_nullable, column_default 
            FROM information_schema.columns 
            WHERE table_name = $1 
            ORDER BY ordinal_position
            """
            schema_rows = await conn.fetch(schema_query, table_name)
            
            # Get all data from table
            data_query = f"SELECT * FROM {table_name}"
            data_rows = await conn.fetch(data_query)
            
            # Convert rows to dictionaries
            data_list = []
            for row in data_rows:
                row_dict = dict(row)
                # Convert datetime objects to ISO strings
                for key, value in row_dict.items():
                    if hasattr(value, 'isoformat'):
                        row_dict[key] = value.isoformat()
                data_list.append(row_dict)
            
            # Build schema info
            schema_info = {}
            for row in schema_rows:
                col_name = row['column_name']
                data_type = row['data_type']
                nullable = "NULL" if row['is_nullable'] == 'YES' else "NOT NULL"
                default = f"DEFAULT {row['column_default']}" if row['column_default'] else ""
                schema_info[col_name] = f"{data_type} {nullable} {default}".strip()
            
            export_data["tx_sniper_database"]["tables"][table_name] = {
                "schema": schema_info,
                "data": data_list,
                "record_count": len(data_list)
            }
            
            total_records += len(data_list)
            print(f"  └── {len(data_list)} records exported")
        
        # Add summary
        export_data["tx_sniper_database"]["summary"] = {
            "total_tables": len(tables),
            "total_records": total_records,
            "database_status": "populated" if total_records > 0 else "empty",
            "export_notes": "Complete database structure and data export"
        }
        
        # Write to file
        filename = f"tx_sniper_db_export_{datetime.now().strftime('%Y%m%d_%H%M%S')}.json"
        with open(filename, 'w') as f:
            json.dump(export_data, f, indent=2, default=str)
        
        print(f"📁 Database exported to: {filename}")
        print(f"📊 Summary: {len(tables)} tables, {total_records} total records")
        
        # Close connection
        await conn.close()
        
    except Exception as e:
        print(f"❌ Export failed: {e}")

if __name__ == "__main__":
    asyncio.run(export_database())