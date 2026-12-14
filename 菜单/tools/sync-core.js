/* 把 shared/core.js 同步到前端和云函数目录，避免两边逻辑不一致。 */
'use strict';

const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const source = path.join(root, 'shared', 'core.js');
const targets = [
  path.join(root, 'web', 'js', 'core.js'),
  path.join(root, 'functions', 'menuApi', 'core.js')
];

const content = fs.readFileSync(source, 'utf8');
for (const target of targets) {
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, content, 'utf8');
  console.log('synced ->', path.relative(root, target));
}
