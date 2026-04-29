'use strict';

const jsforce = require('jsforce');
const { execSync } = require('child_process');
const logger = require('../utils/logger');

// In-memory token cache — refreshed every 90 min automatically
let cachedToken = process.env.SF_ACCESS_TOKEN || null;
let cachedInstanceUrl = process.env.SF_INSTANCE_URL || null;
let tokenFetchedAt = cachedToken ? Date.now() : 0;

const TOKEN_TTL_MS = 90 * 60 * 1000; // refresh every 90 min (tokens last ~2h)

function getFreshTokenFromCli() {
  const candidates = [
    'sf',
    '/usr/local/bin/sf',
    '/opt/homebrew/bin/sf',
    `${process.env.HOME}/.local/bin/sf`,
  ];

  for (const bin of candidates) {
    try {
      const raw = execSync(
        `${bin} org display --target-org dev-sandbox --json`,
        { encoding: 'utf-8', stdio: ['pipe', 'pipe', 'pipe'] }
      );
      const parsed = JSON.parse(raw);
      if (parsed.status === 0 && parsed.result?.accessToken) {
        return {
          accessToken: parsed.result.accessToken,
          instanceUrl: parsed.result.instanceUrl,
        };
      }
    } catch (_) {
      // try next candidate
    }
  }
  throw new Error('SF CLI token refresh failed — run: npm run refresh-token');
}

function refreshToken() {
  logger.info('Refreshing Salesforce access token via SF CLI');
  const { accessToken, instanceUrl } = getFreshTokenFromCli();
  cachedToken = accessToken;
  cachedInstanceUrl = instanceUrl;
  tokenFetchedAt = Date.now();
  logger.info('Salesforce token refreshed', { instanceUrl });
}

// Auto-refresh every 90 minutes while the process is alive
setInterval(() => {
  try {
    refreshToken();
  } catch (err) {
    logger.error('Scheduled SF token refresh failed', err);
  }
}, TOKEN_TTL_MS).unref(); // .unref() so this timer doesn't block process exit

async function getConnection() {
  const tokenAge = Date.now() - tokenFetchedAt;

  if (!cachedToken || tokenAge > TOKEN_TTL_MS) {
    refreshToken();
  }

  return new jsforce.Connection({
    accessToken: cachedToken,
    instanceUrl: cachedInstanceUrl,
  });
}

module.exports = { getConnection };
