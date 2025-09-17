#!/usr/bin/env node

import http from 'http';
import { WebSocket } from 'ws';

console.log('🔍 TX Sniper System Diagnostic\n');

function checkEndpoint(url, name) {
  return new Promise((resolve) => {
    http.get(url, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        if (res.statusCode === 200) {
          try {
            const json = JSON.parse(data);
            console.log(`✅ ${name}: Working (${Array.isArray(json) ? json.length + ' items' : 'OK'})`);
          } catch {
            console.log(`✅ ${name}: Working (non-JSON response)`);
          }
        } else {
          console.log(`❌ ${name}: HTTP ${res.statusCode}`);
        }
        resolve();
      });
    }).on('error', (err) => {
      console.log(`❌ ${name}: ${err.message}`);
      resolve();
    });
  });
}

async function runDiagnostics() {
  console.log('1️⃣ Checking API Endpoints:');
  await checkEndpoint('http://localhost:5173/api/tokens', 'Tokens API');
  await checkEndpoint('http://localhost:5173/api/alerts', 'Alerts API');
  await checkEndpoint('http://localhost:5173/api/scanner/stats', 'Scanner Stats');
  
  console.log('\n2️⃣ Checking WebSocket:');
  try {
    const ws = new WebSocket('ws://localhost:5173/ws');
    
    await new Promise((resolve) => {
      ws.on('open', () => {
        console.log('✅ WebSocket: Connected');
        ws.close();
        resolve();
      });
      
      ws.on('error', (err) => {
        console.log(`❌ WebSocket: ${err.message}`);
        resolve();
      });
      
      setTimeout(() => {
        console.log('❌ WebSocket: Connection timeout');
        ws.close();
        resolve();
      }, 5000);
    });
  } catch (err) {
    console.log(`❌ WebSocket: ${err.message}`);
  }
  
  console.log('\n3️⃣ Checking Blockchain Monitoring:');
  console.log('🔄 This runs in the background and detects new tokens');
  console.log('📊 Check server logs for "New token detected" messages');
  console.log('⏱️ Ethereum: Polls every 45 seconds');
  console.log('⏱️ BSC: Polls every 60 seconds');
  
  console.log('\n4️⃣ Common Issues:');
  console.log('- If APIs return empty arrays, no tokens have been detected yet');
  console.log('- Blockchain monitoring requires actual new token launches to detect');
  console.log('- Rate limits may slow down detection (see RATE_LIMITS.md)');
  console.log('- Public RPCs may miss some events');
  
  console.log('\n5️⃣ To Test Manually:');
  console.log('1. Search for a token: http://localhost:3000/api/search?q=SHIB');
  console.log('2. This will pull from DexScreener if no local tokens exist');
  console.log('3. Check the frontend at http://localhost:3000');
}

runDiagnostics().catch(console.error);