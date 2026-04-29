'use strict';
require('dotenv').config();
const { getConnection } = require('../src/salesforce/auth');
const { fetchActiveAssignments } = require('../src/salesforce/queries');

(async () => {
  console.log('\n--- Salesforce Auth + Query Test ---\n');
  try {
    const conn = await getConnection();
    console.log('✅ Connection established:', conn.instanceUrl);

    const assignments = await fetchActiveAssignments(process.env.SF_RESOURCE_ID);
    console.log(`✅ Found ${assignments.length} active assignments:`);
    assignments.forEach((a) => {
      console.log(`   - ${a.Name} | Project: ${a.Project__r?.Name} (${a.Project__r?.ProjectCode__c})`);
    });
  } catch (err) {
    console.error('❌ Error:', err.message);
    process.exit(1);
  }
})();
