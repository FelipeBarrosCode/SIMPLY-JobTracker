// Script to import CLIENT_ID from .env and update manifest.json
const fs = require('fs');
const path = require('path');

// Read .env file
const envPath = path.join(__dirname, '.env');

if (!fs.existsSync(envPath)) {
  console.error('❌ .env file not found!');
  console.log('💡 Create a .env file with: CLIENT_ID=your-client-id.apps.googleusercontent.com');
  process.exit(1);
}

const envContent = fs.readFileSync(envPath, 'utf8');
const clientIdMatch = envContent.match(/CLIENT_ID=(.+)/);

if (!clientIdMatch || !clientIdMatch[1].trim()) {
  console.error('❌ CLIENT_ID not found in .env file!');
  console.log('💡 Add to .env: CLIENT_ID=your-client-id.apps.googleusercontent.com');
  process.exit(1);
}

const clientId = clientIdMatch[1].trim();

// Read and update manifest.json
const manifestPath = path.join(__dirname, 'manifest.json');
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

manifest.oauth2.client_id = clientId;

// Write updated manifest
fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');

console.log('✅ Successfully updated manifest.json with CLIENT_ID from .env');
console.log('📝 CLIENT_ID:', clientId);

