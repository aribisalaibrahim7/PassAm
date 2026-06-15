const fs = require('fs');
const path = require('path');

const content = fs.readFileSync(path.join(__dirname, 'node_modules/@ai-sdk/provider-utils/dist/index.d.ts'), 'utf8');
const lines = content.split('\n');
for (let j = 0; j < 25; j++) {
  console.log(`Line ${1030+j}: ${lines[1029+j]}`);
}
