'use strict';

// All Salesforce field API names live here.
// To migrate to Certinia PSA, swap the values in this file only.
const fields = {
  // Project__c
  project: {
    object: 'Project__c',
    name: 'Name',
    code: 'ProjectCode__c',
    status: 'Status__c',
    startDate: 'StartDate__c',
    endDate: 'EndDate__c',
    description: 'Description__c',
  },

  // Resource__c
  resource: {
    object: 'Resource__c',
    name: 'Name',
    salesforceUser: 'SalesforceUser__c',
    email: 'Email__c',
    isActive: 'IsActive__c',
  },

  // Assignment__c
  assignment: {
    object: 'Assignment__c',
    name: 'Name',
    project: 'Project__c',
    projectName: 'Project__r.Name',
    projectCode: 'Project__r.ProjectCode__c',
    resource: 'Resource__c',
    status: 'Status__c',
    startDate: 'StartDate__c',
    endDate: 'EndDate__c',
    plannedHours: 'PlannedHours__c',
  },

  // TimecardHeader__c
  timecard: {
    object: 'TimecardHeader__c',
    name: 'Name',
    project: 'Project__c',
    assignment: 'Assignment__c',
    assignmentName: 'Assignment__r.Name',
    resource: 'Resource__c',
    startDate: 'StartDate__c',
    endDate: 'EndDate__c',
    monday: 'MondayHours__c',
    tuesday: 'TuesdayHours__c',
    wednesday: 'WednesdayHours__c',
    thursday: 'ThursdayHours__c',
    friday: 'FridayHours__c',
    total: 'TotalHours__c',
    status: 'Status__c',
    description: 'Description__c',
    mondayDesc: 'MondayDescription__c',
    tuesdayDesc: 'TuesdayDescription__c',
    wednesdayDesc: 'WednesdayDescription__c',
    thursdayDesc: 'ThursdayDescription__c',
    fridayDesc: 'FridayDescription__c',
  },
};

module.exports = fields;
