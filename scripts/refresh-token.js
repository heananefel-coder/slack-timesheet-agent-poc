'use strict';

// Grabs a fresh SF access token from the CLI and writes it to .env
// Run with: npm run refresh-token

const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const envPath = path.join(__dirname, '../.env');

const raw = execSync('sf org display --target-org dev-sandbox --json', {
  encoding: 'utf-8',
  stdio: ['pipe', 'pipe', 'pipe'],
});

const parsed = JSON.parse(raw);
if (parsed.status !== 0 || !parsed.result?.accessToken) {
  console.error('Failed to get token from SF CLI:', raw);
  process.exit(1);
}

const { accessToken, instanceUrl } = parsed.result;

let env = fs.readFileSync(envPath, 'utf-8');
env = env.replace(/^SF_ACCESS_TOKEN=.*/m, `SF_ACCESS_TOKEN=${accessToken}`);
env = env.replace(/^SF_INSTANCE_URL=.*/m, `SF_INSTANCE_URL=${instanceUrl}`);
fs.writeFileSync(envPath, env);

console.log('✅ .env updated with fresh SF token');
console.log('   Instance:', instanceUrl);
console.log('   Token expires in ~2 hours. Run `npm run refresh-token` to renew.');
