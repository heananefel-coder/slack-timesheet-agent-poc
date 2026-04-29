'use strict';

const { getConnection } = require('./auth');
const { fetchTimecardForWeek } = require('./queries');
const { getWeekEnd } = require('../utils/dateHelpers');
const f = require('../config/fieldMap');
const logger = require('../utils/logger');

const RESOURCE_ID = process.env.SF_RESOURCE_ID;

async function upsertTimecard(entry) {
  const {
    assignmentId, projectId, weekStart,
    monday, tuesday, wednesday, thursday, friday,
    mondayDesc, tuesdayDesc, wednesdayDesc, thursdayDesc, fridayDesc,
  } = entry;
  const conn = await getConnection();
  const weekEnd = getWeekEnd(weekStart);

  const record = {
    [f.timecard.project]: projectId,
    [f.timecard.assignment]: assignmentId,
    [f.timecard.resource]: RESOURCE_ID,
    [f.timecard.startDate]: weekStart,
    [f.timecard.endDate]: weekEnd,
    [f.timecard.monday]: monday ?? 0,
    [f.timecard.tuesday]: tuesday ?? 0,
    [f.timecard.wednesday]: wednesday ?? 0,
    [f.timecard.thursday]: thursday ?? 0,
    [f.timecard.friday]: friday ?? 0,
    [f.timecard.status]: 'Saved',
    ...(mondayDesc    ? { [f.timecard.mondayDesc]:    mondayDesc    } : {}),
    ...(tuesdayDesc   ? { [f.timecard.tuesdayDesc]:   tuesdayDesc   } : {}),
    ...(wednesdayDesc ? { [f.timecard.wednesdayDesc]: wednesdayDesc } : {}),
    ...(thursdayDesc  ? { [f.timecard.thursdayDesc]:  thursdayDesc  } : {}),
    ...(fridayDesc    ? { [f.timecard.fridayDesc]:    fridayDesc    } : {}),
  };

  const existing = await fetchTimecardForWeek(RESOURCE_ID, weekStart, assignmentId);

  if (existing) {
    logger.info('Updating existing timecard', { id: existing.Id });
    await conn.sobject(f.timecard.object).update({ Id: existing.Id, ...record });
    return { success: true, timecardId: existing.Id, action: 'updated' };
  }

  logger.info('Creating new timecard', { assignmentId, weekStart });
  const result = await conn.sobject(f.timecard.object).create(record);
  if (!result.success) throw new Error(`SF create failed: ${JSON.stringify(result.errors)}`);
  return { success: true, timecardId: result.id, action: 'created' };
}

async function submitWeekTimecards(timecardIds) {
  const conn = await getConnection();
  const records = timecardIds.map((id) => ({
    Id: id,
    [f.timecard.status]: 'Submitted',
  }));
  logger.info(`Submitting ${records.length} timecard(s)`);
  const results = await conn.sobject(f.timecard.object).update(records);
  return results;
}

module.exports = { upsertTimecard, submitWeekTimecards };
