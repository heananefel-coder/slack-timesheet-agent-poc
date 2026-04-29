'use strict';

const { fetchActiveAssignments, fetchAllTimecardsForWeek } = require('../salesforce/queries');
const { upsertTimecard, submitWeekTimecards } = require('../salesforce/timecards');
const { getWeekStart, getWeekEnd } = require('../utils/dateHelpers');
const logger = require('../utils/logger');

const RESOURCE_ID = process.env.SF_RESOURCE_ID;

async function queryAssignments() {
  if (!RESOURCE_ID) throw new Error('SF_RESOURCE_ID is not set in .env');
  logger.info('queryAssignments: calling fetchActiveAssignments', { resourceId: RESOURCE_ID });
  const records = await fetchActiveAssignments(RESOURCE_ID);
  logger.info(`queryAssignments: fetched ${records.length} records`);

  return records.map((r) => ({
    id: r.Id,
    name: r.Name,
    projectId: r.Project__c,
    projectName: r.Project__r?.Name ?? '',
    projectCode: r.Project__r?.ProjectCode__c ?? '',
    startDate: r.StartDate__c,
    endDate: r.EndDate__c,
  }));
}

function previewTimecard({ entries }) {
  const weekStart = entries[0]?.weekStart ?? 'unknown week';
  const weekEnd = entries[0]?.weekStart ? getWeekEnd(entries[0].weekStart) : '';
  const days = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday'];
  const dayLabels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];

  const descKeys = ['mondayDesc','tuesdayDesc','wednesdayDesc','thursdayDesc','fridayDesc'];
  const rows = entries.flatMap((e) => {
    const dayHours = days.map((d) => (e[d] ? `${e[d]}h` : '-')).join(' | ');
    const total = days.reduce((sum, d) => sum + (e[d] || 0), 0);
    const lines = [`${e.projectCode || e.projectName} | ${dayHours} | *${total}h*`];
    const notes = days
      .map((d, i) => e[d] && e[descKeys[i]] ? `  ${dayLabels[i]}: ${e[descKeys[i]]}` : null)
      .filter(Boolean);
    if (notes.length) lines.push(...notes);
    return lines;
  });

  const grandTotal = entries.reduce(
    (sum, e) => sum + days.reduce((s, d) => s + (e[d] || 0), 0),
    0
  );

  const header = `Mon | Tue | Wed | Thu | Fri | Total`;
  const divider = `--- | --- | --- | --- | --- | -----`;

  return [
    `*Timecard Preview — week of ${weekStart} to ${weekEnd}*`,
    '',
    `Project | ${header}`,
    `------- | ${divider}`,
    ...rows,
    '',
    `*Weekly total: ${grandTotal}h*`,
    '',
    'Reply *yes* to save, or tell me what to change.',
  ].join('\n');
}

async function saveTimecard({ entries }) {
  const results = [];
  for (const entry of entries) {
    try {
      const result = await upsertTimecard(entry);
      logger.info('Timecard saved', result);
      results.push(result);
    } catch (err) {
      logger.error('Failed to save timecard', err);
      results.push({ success: false, error: err.message });
    }
  }
  return results;
}

const MIN_WEEKLY_HOURS = 40;
const DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday'];

async function checkWeekHours({ weekStart }) {
  const resolvedWeekStart = weekStart || getWeekStart();
  const records = await fetchAllTimecardsForWeek(RESOURCE_ID, resolvedWeekStart);
  const weekEnd = getWeekEnd(resolvedWeekStart);

  const breakdown = records.map((r) => {
    const total = DAYS.reduce((sum, d) => {
      const field = `${d.charAt(0).toUpperCase() + d.slice(1)}Hours__c`;
      return sum + (r[field] || 0);
    }, 0);
    return {
      id: r.Id,
      assignment: r.Assignment__r?.Name ?? r.Assignment__c,
      status: r.Status__c,
      total,
    };
  });

  const grandTotal = breakdown.reduce((sum, b) => sum + b.total, 0);
  const eligible = grandTotal >= MIN_WEEKLY_HOURS;
  const alreadySubmitted = breakdown.filter((b) => b.status === 'Submitted');
  const toSubmit = breakdown.filter((b) => b.status === 'Saved');

  logger.info('checkWeekHours', { weekStart: resolvedWeekStart, grandTotal, eligible });

  return {
    weekStart: resolvedWeekStart,
    weekEnd,
    grandTotal,
    eligible,
    shortfall: eligible ? 0 : MIN_WEEKLY_HOURS - grandTotal,
    breakdown,
    toSubmit: toSubmit.map((b) => b.id),
    alreadySubmitted: alreadySubmitted.length,
  };
}

async function submitWeek({ weekStart }) {
  const resolvedWeekStart = weekStart || getWeekStart();
  const records = await fetchAllTimecardsForWeek(RESOURCE_ID, resolvedWeekStart);

  const toSubmit = records.filter((r) => r.Status__c === 'Saved');
  if (toSubmit.length === 0) {
    return { success: false, message: 'No Saved timecards found for this week to submit.' };
  }

  const grandTotal = toSubmit.reduce((sum, r) => {
    return sum + DAYS.reduce((s, d) => {
      const field = `${d.charAt(0).toUpperCase() + d.slice(1)}Hours__c`;
      return s + (r[field] || 0);
    }, 0);
  }, 0);

  if (grandTotal < MIN_WEEKLY_HOURS) {
    return {
      success: false,
      message: `Cannot submit — only ${grandTotal}h logged. Minimum is ${MIN_WEEKLY_HOURS}h.`,
    };
  }

  const ids = toSubmit.map((r) => r.Id);
  await submitWeekTimecards(ids);
  logger.info(`Submitted ${ids.length} timecard(s) for week of ${resolvedWeekStart}`);

  return {
    success: true,
    submitted: ids.length,
    totalHours: grandTotal,
    weekStart: resolvedWeekStart,
  };
}

const toolHandlers = {
  query_assignments: queryAssignments,
  preview_timecard: previewTimecard,
  save_timecard: saveTimecard,
  check_week_hours: checkWeekHours,
  submit_week: submitWeek,
};

async function executeTool(toolName, toolInput) {
  const handler = toolHandlers[toolName];
  if (!handler) throw new Error(`Unknown tool: ${toolName}`);
  return handler(toolInput);
}

module.exports = { executeTool };
