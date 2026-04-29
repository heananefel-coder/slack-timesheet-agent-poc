'use strict';

const toolDefinitions = [
  {
    name: 'query_assignments',
    description:
      'Fetch active project assignments for Herb from Salesforce. ' +
      'Call this before logging hours so you have the correct assignmentId and projectId.',
    input_schema: { type: 'object', properties: {}, required: [] },
  },
  {
    name: 'preview_timecard',
    description:
      'REQUIRED STEP: Generate a formatted confirmation summary of proposed timecard entries. ' +
      'You MUST call this tool before save_timecard — never write your own preview. ' +
      'Show the tool output to the user and wait for confirmation before saving.',
    input_schema: {
      type: 'object',
      properties: {
        entries: {
          type: 'array',
          description: 'Proposed timecard entries to preview',
          items: {
            type: 'object',
            properties: {
              assignmentId: { type: 'string' },
              projectId:    { type: 'string' },
              projectName:  { type: 'string' },
              projectCode:  { type: 'string' },
              weekStart:    { type: 'string', description: 'Monday of the week, YYYY-MM-DD' },
              monday:       { type: 'number' },
              tuesday:      { type: 'number' },
              wednesday:    { type: 'number' },
              thursday:     { type: 'number' },
              friday:       { type: 'number' },
            },
            required: ['assignmentId', 'projectId', 'projectName', 'weekStart'],
          },
        },
      },
      required: ['entries'],
    },
  },
  {
    name: 'save_timecard',
    description:
      'Create or update TimecardHeader records in Salesforce. ' +
      'Only call this AFTER the user confirms the preview (yes/confirm/save/looks good). ' +
      'Use the EXACT SAME entries from the preview_timecard call — do not change values. ' +
      'Never set status to Submitted — always Saved.',
    input_schema: {
      type: 'object',
      properties: {
        entries: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              assignmentId: { type: 'string' },
              projectId:    { type: 'string' },
              weekStart:    { type: 'string', description: 'Monday of the week, YYYY-MM-DD' },
              monday:       { type: 'number', default: 0 },
              tuesday:      { type: 'number', default: 0 },
              wednesday:    { type: 'number', default: 0 },
              thursday:     { type: 'number', default: 0 },
              friday:       { type: 'number', default: 0 },
              mondayDesc:    { type: 'string', description: 'What was worked on Monday' },
              tuesdayDesc:   { type: 'string', description: 'What was worked on Tuesday' },
              wednesdayDesc: { type: 'string', description: 'What was worked on Wednesday' },
              thursdayDesc:  { type: 'string', description: 'What was worked on Thursday' },
              fridayDesc:    { type: 'string', description: 'What was worked on Friday' },
            },
            required: ['assignmentId', 'projectId', 'weekStart'],
          },
        },
      },
      required: ['entries'],
    },
  },
  {
    name: 'check_week_hours',
    description:
      'Check total logged hours for a given week across all assignments. ' +
      'Call this when the user wants to submit their timesheet. ' +
      'Returns a breakdown per assignment and whether the 40h minimum is met. ' +
      'If total >= 40, show the breakdown and ask for confirmation before calling submit_week.',
    input_schema: {
      type: 'object',
      properties: {
        weekStart: {
          type: 'string',
          description: 'Monday of the week to check, YYYY-MM-DD.',
        },
      },
      required: ['weekStart'],
    },
  },
  {
    name: 'submit_week',
    description:
      'Set all Saved timecards for a given week to Submitted. ' +
      'Only call this AFTER check_week_hours confirmed total >= 40h AND the user explicitly confirmed. ' +
      'This locks the timecards — they cannot be edited without admin intervention.',
    input_schema: {
      type: 'object',
      properties: {
        weekStart: {
          type: 'string',
          description: 'Monday of the week to submit, YYYY-MM-DD.',
        },
      },
      required: ['weekStart'],
    },
  },
];

module.exports = { toolDefinitions };
