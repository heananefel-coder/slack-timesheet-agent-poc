// Seed data for Slack Timesheet Agent dev sandbox
// Run with: sf apex run --file scripts/seed-data.apex --target-org dev-sandbox
// After running, copy the Resource Id from the debug log and set SF_RESOURCE_ID in .env

Resource__c herb = new Resource__c(
    Name = 'Herb',
    IsActive__c = true
);
insert herb;

List<Project__c> projects = new List<Project__c>{
    new Project__c(Name = 'PFD Supplier Portal', ProjectCode__c = 'PFD', Status__c = 'Active',
                   StartDate__c = Date.newInstance(2025, 1, 1), EndDate__c = Date.newInstance(2026, 12, 31),
                   Description__c = 'Supplier Portal SRM platform build'),
    new Project__c(Name = 'Internal - Monks', ProjectCode__c = 'INT', Status__c = 'Active',
                   StartDate__c = Date.newInstance(2025, 1, 1), EndDate__c = Date.newInstance(2026, 12, 31),
                   Description__c = 'Internal meetings, admin, training'),
    new Project__c(Name = 'Pre-Sales Discovery', ProjectCode__c = 'PRESALES', Status__c = 'Active',
                   StartDate__c = Date.newInstance(2026, 3, 1), EndDate__c = Date.newInstance(2026, 9, 30),
                   Description__c = 'Pre-sales technical discovery and proposals')
};
insert projects;

List<Assignment__c> assignments = new List<Assignment__c>{
    new Assignment__c(Name = 'Herb - PFD Supplier Portal', Project__c = projects[0].Id,
                      Resource__c = herb.Id, Status__c = 'Accepted',
                      StartDate__c = Date.newInstance(2025, 1, 1), EndDate__c = Date.newInstance(2026, 12, 31),
                      PlannedHours__c = 2000),
    new Assignment__c(Name = 'Herb - Internal', Project__c = projects[1].Id,
                      Resource__c = herb.Id, Status__c = 'Accepted',
                      StartDate__c = Date.newInstance(2025, 1, 1), EndDate__c = Date.newInstance(2026, 12, 31),
                      PlannedHours__c = 500),
    new Assignment__c(Name = 'Herb - Pre-Sales', Project__c = projects[2].Id,
                      Resource__c = herb.Id, Status__c = 'Accepted',
                      StartDate__c = Date.newInstance(2026, 3, 1), EndDate__c = Date.newInstance(2026, 9, 30),
                      PlannedHours__c = 200)
};
insert assignments;

System.debug('Resource Id: ' + herb.Id);
System.debug('Assignments created: ' + assignments.size());
System.debug('--- Copy the Resource Id above into SF_RESOURCE_ID in your .env ---');
