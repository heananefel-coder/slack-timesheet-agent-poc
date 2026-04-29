'use strict';

const Anthropic = require('@anthropic-ai/sdk');
const fs = require('fs');
const path = require('path');
const { toolDefinitions } = require('./tools');
const { executeTool } = require('./handlers');
const logger = require('../utils/logger');

const { getWeekStart, getWeekEnd } = require('../utils/dateHelpers');

const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

const systemPrompt = fs.readFileSync(
  path.join(__dirname, '../prompts/system.md'),
  'utf-8'
);

function getDateContext() {
  const today = new Date();
  const days = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
  const weekStart = getWeekStart(today);
  const weekEnd = getWeekEnd(weekStart);
  return `[Today is ${today.toISOString().slice(0,10)} (${days[today.getDay()]}). Current week: ${weekStart} to ${weekEnd}]`;
}

// Per-channel conversation history
const conversationHistory = new Map();
const historyTimestamps = new Map();
const HISTORY_TTL_MS = 30 * 60 * 1000;

function pruneStaleHistory() {
  const now = Date.now();
  for (const [key, ts] of historyTimestamps) {
    if (now - ts > HISTORY_TTL_MS) {
      conversationHistory.delete(key);
      historyTimestamps.delete(key);
    }
  }
}

async function processMessage(channelId, userText) {
  pruneStaleHistory();

  if (!conversationHistory.has(channelId)) {
    conversationHistory.set(channelId, []);
  }
  const history = conversationHistory.get(channelId);
  historyTimestamps.set(channelId, Date.now());

  history.push({ role: 'user', content: `${getDateContext()}\n\n${userText}` });

  // Tool-use agentic loop
  while (true) {
    const response = await client.messages.create({
      model: 'claude-opus-4-7',
      max_tokens: 4096,
      system: [
        {
          type: 'text',
          text: systemPrompt,
          cache_control: { type: 'ephemeral' },
        },
      ],
      tools: toolDefinitions,
      messages: history,
    });

    logger.info('Claude response', {
      stopReason: response.stop_reason,
      inputTokens: response.usage.input_tokens,
      cacheRead: response.usage.cache_read_input_tokens,
      outputTokens: response.usage.output_tokens,
    });

    if (response.stop_reason === 'end_turn') {
      const text = response.content
        .filter((b) => b.type === 'text')
        .map((b) => b.text)
        .join('');
      history.push({ role: 'assistant', content: response.content });
      return text;
    }

    if (response.stop_reason === 'tool_use') {
      // Append assistant turn (contains tool_use blocks)
      history.push({ role: 'assistant', content: response.content });

      // Execute all requested tools
      const toolResults = [];
      for (const block of response.content) {
        if (block.type !== 'tool_use') continue;

        logger.info(`Executing tool: ${block.name}`);
        let result;
        try {
          result = await executeTool(block.name, block.input);
        } catch (err) {
          logger.error(`Tool ${block.name} failed`, err);
          result = { error: err.message };
        }

        toolResults.push({
          type: 'tool_result',
          tool_use_id: block.id,
          content: JSON.stringify(result),
        });
      }

      history.push({ role: 'user', content: toolResults });
      // Loop continues — Claude will process results and either respond or call more tools
    }
  }
}

function clearHistory(channelId) {
  conversationHistory.delete(channelId);
  historyTimestamps.delete(channelId);
}

module.exports = { processMessage, clearHistory };
