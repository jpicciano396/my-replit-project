#!/usr/bin/env python3
"""
TX Sniper Live Data Export Tool
Exports ALL live data from your running TX Sniper application
"""

import json
import requests
from datetime import datetime

def export_live_data():
    """Export all live data from TX Sniper APIs"""
    
    base_url = "http://localhost:5000"
    
    print("🎯 TX Sniper Live Database Export")
    print("=" * 50)
    
    # Export structure
    export_data = {
        "export_timestamp": datetime.now().isoformat(),
        "export_type": "live_in_memory_data",
        "source": "TX_Sniper_APIs",
        "data": {}
    }
    
    total_records = 0
    
    try:
        # Get live tokens
        print("📊 Fetching live tokens...")
        tokens_response = requests.get(f"{base_url}/api/tokens/recent", timeout=10)
        if tokens_response.status_code == 200:
            tokens_data = tokens_response.json()
            export_data["data"]["tokens"] = {
                "records": tokens_data,
                "count": len(tokens_data)
            }
            total_records += len(tokens_data)
            print(f"  ✅ {len(tokens_data)} tokens exported")
        else:
            print(f"  ❌ Failed to get tokens: {tokens_response.status_code}")
            export_data["data"]["tokens"] = {"records": [], "count": 0}
        
        # Get live alerts
        print("🚨 Fetching alerts...")
        alerts_response = requests.get(f"{base_url}/api/alerts", timeout=10)
        if alerts_response.status_code == 200:
            alerts_data = alerts_response.json()
            export_data["data"]["alerts"] = {
                "records": alerts_data,
                "count": len(alerts_data)
            }
            total_records += len(alerts_data)
            print(f"  ✅ {len(alerts_data)} alerts exported")
        else:
            print(f"  ❌ Failed to get alerts: {alerts_response.status_code}")
            export_data["data"]["alerts"] = {"records": [], "count": 0}
        
        # Get stats
        print("📈 Fetching scanner stats...")
        stats_response = requests.get(f"{base_url}/api/stats", timeout=10)
        if stats_response.status_code == 200:
            stats_data = stats_response.json()
            export_data["data"]["scanner_stats"] = {
                "records": [stats_data] if stats_data else [],
                "count": 1 if stats_data else 0
            }
            if stats_data:
                total_records += 1
            print(f"  ✅ Scanner stats exported")
        else:
            print(f"  ❌ Failed to get stats: {stats_response.status_code}")
            export_data["data"]["scanner_stats"] = {"records": [], "count": 0}
        
        # Get paper trading accounts
        print("💼 Fetching paper trading accounts...")
        accounts_response = requests.get(f"{base_url}/api/paper-trading/accounts", timeout=10)
        if accounts_response.status_code == 200:
            accounts_data = accounts_response.json()
            export_data["data"]["paper_trading_accounts"] = {
                "records": accounts_data,
                "count": len(accounts_data)
            }
            total_records += len(accounts_data)
            print(f"  ✅ {len(accounts_data)} paper trading accounts exported")
        else:
            print(f"  ❌ Failed to get accounts: {accounts_response.status_code}")
            export_data["data"]["paper_trading_accounts"] = {"records": [], "count": 0}
            
        # Try to get more endpoints
        additional_endpoints = [
            "/api/paper-accounts",
            "/api/tokens/all"
        ]
        
        for endpoint in additional_endpoints:
            try:
                print(f"🔍 Checking additional endpoint: {endpoint}")
                response = requests.get(f"{base_url}{endpoint}", timeout=5)
                if response.status_code == 200:
                    data = response.json()
                    if data:
                        key = endpoint.replace("/api/", "").replace("/", "_")
                        export_data["data"][key] = {
                            "records": data if isinstance(data, list) else [data],
                            "count": len(data) if isinstance(data, list) else 1
                        }
                        total_records += len(data) if isinstance(data, list) else 1
                        print(f"  ✅ Found data at {endpoint}")
            except:
                pass
        
        # Add summary
        export_data["summary"] = {
            "total_endpoints": len([k for k in export_data["data"].keys()]),
            "total_records": total_records,
            "export_status": "success" if total_records > 0 else "no_data_found",
            "notes": "This is LIVE data from your running TX Sniper application"
        }
        
        # Write to timestamped file
        filename = f"tx_sniper_LIVE_export_{datetime.now().strftime('%Y%m%d_%H%M%S')}.json"
        with open(filename, 'w') as f:
            json.dump(export_data, f, indent=2)
        
        print("=" * 50)
        print(f"📁 LIVE database exported to: {filename}")
        print(f"📊 Total records captured: {total_records}")
        
        if total_records > 0:
            print("🎉 SUCCESS! Found live data in your system!")
            print("\nData breakdown:")
            for key, data in export_data["data"].items():
                if data["count"] > 0:
                    print(f"  • {key}: {data['count']} records")
        else:
            print("⚠️  No live data found - system may be in initialization phase")
        
        return filename, total_records
        
    except Exception as e:
        print(f"❌ Export failed: {e}")
        return None, 0

if __name__ == "__main__":
    export_live_data()