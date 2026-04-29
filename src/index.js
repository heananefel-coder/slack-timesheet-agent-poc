'use strict';

require('dotenv').config();

const { App } = require('@slack/bolt');
const { registerEvents } = require('./slack/events');
const { registerActions } = require('./slack/actions');
const logger = require('./utils/logger');

const app = new App({
  token: process.env.SLACK_BOT_TOKEN,
  signingSecret: process.env.SLACK_SIGNING_SECRET,
  socketMode: true,
  appToken: process.env.SLACK_APP_TOKEN,
});

registerEvents(app);
registerActions(app);

(async () => {
  try {
    await app.start();
    logger.info('Slack Timesheet Agent is running (Socket Mode)');
  } catch (err) {
    logger.error('Failed to start app', err);
    process.exit(1);
  }
})();
