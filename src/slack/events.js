'use strict';

const { processMessage, clearHistory } = require('../agent/orchestrator');
const logger = require('../utils/logger');

function registerEvents(app) {
  app.message(async ({ message, say }) => {
    // Ignore bot messages, message edits, and deletions
    if (message.bot_id || message.subtype) return;
    // Only handle DMs
    if (message.channel_type !== 'im') return;

    const text = message.text?.trim();
    if (!text) return;

    logger.info(`DM from ${message.user}`, { text });

    // /reset clears conversation history for the channel
    if (text.toLowerCase() === 'reset') {
      clearHistory(message.channel);
      await say('Conversation cleared. Starting fresh!');
      return;
    }

    try {
      const reply = await processMessage(message.channel, text);
      await say({ text: reply });
    } catch (err) {
      logger.error('Failed to process message', err);
      await say('Sorry, something went wrong. Try again in a moment.');
    }
  });
}

module.exports = { registerEvents };
