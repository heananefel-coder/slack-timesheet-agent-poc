'use strict';

const { startOfWeek, addDays, format, parseISO } = require('date-fns');

// Monday of the week containing `date`
function getWeekStart(date = new Date()) {
  const monday = startOfWeek(date, { weekStartsOn: 1 });
  return format(monday, 'yyyy-MM-dd');
}

// Friday = Monday + 4 days
function getWeekEnd(weekStartStr) {
  const monday = parseISO(weekStartStr);
  return format(addDays(monday, 4), 'yyyy-MM-dd');
}

// Day name → index offset from Monday (0–4)
const DAY_OFFSET = { monday: 0, tuesday: 1, wednesday: 2, thursday: 3, friday: 4 };

function dayNameToDate(weekStartStr, dayName) {
  const monday = parseISO(weekStartStr);
  const offset = DAY_OFFSET[dayName.toLowerCase()];
  if (offset === undefined) throw new Error(`Unknown day: ${dayName}`);
  return format(addDays(monday, offset), 'yyyy-MM-dd');
}

module.exports = { getWeekStart, getWeekEnd, dayNameToDate };
