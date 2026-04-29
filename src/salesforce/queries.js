'use strict';

const { getConnection } = require('./auth');
const f = require('../config/fieldMap');
const logger = require('../utils/logger');

async function fetchActiveAssignments(resourceId) {
  const conn = await getConnection();
  const soql = `
    SELECT Id, Name, ${f.assignment.project},
           ${f.assignment.projectName}, ${f.assignment.projectCode},
           ${f.assignment.startDate}, ${f.assignment.endDate},
           ${f.assignment.status}
    FROM   ${f.assignment.object}
    WHERE  ${f.assignment.resource} = '${resourceId}'
      AND  ${f.assignment.status} = 'Accepted'
      AND  ${f.assignment.startDate} <= TODAY
      AND  ${f.assignment.endDate} >= TODAY
  `.trim();

  logger.info('SOQL: fetchActiveAssignments');
  const result = await conn.query(soql);
  return result.records;
}

async function fetchTimecardForWeek(resourceId, weekStart, assignmentId) {
  const conn = await getConnection();
  const soql = `
    SELECT Id,
           ${f.timecard.monday}, ${f.timecard.tuesday}, ${f.timecard.wednesday},
           ${f.timecard.thursday}, ${f.timecard.friday},
           ${f.timecard.status}, ${f.timecard.assignmentName}
    FROM   ${f.timecard.object}
    WHERE  ${f.timecard.resource} = '${resourceId}'
      AND  ${f.timecard.startDate} = ${weekStart}
      AND  ${f.timecard.assignment} = '${assignmentId}'
  `.trim();

  logger.info('SOQL: fetchTimecardForWeek');
  const result = await conn.query(soql);
  return result.records[0] ?? null;
}

async function fetchAllTimecardsForWeek(resourceId, weekStart) {
  const conn = await getConnection();
  const soql = `
    SELECT Id, ${f.timecard.assignmentName},
           ${f.timecard.monday}, ${f.timecard.tuesday}, ${f.timecard.wednesday},
           ${f.timecard.thursday}, ${f.timecard.friday},
           ${f.timecard.status}
    FROM   ${f.timecard.object}
    WHERE  ${f.timecard.resource} = '${resourceId}'
      AND  ${f.timecard.startDate} = ${weekStart}
  `.trim();

  logger.info('SOQL: fetchAllTimecardsForWeek');
  const result = await conn.query(soql);
  return result.records;
}

module.exports = { fetchActiveAssignments, fetchTimecardForWeek, fetchAllTimecardsForWeek };
