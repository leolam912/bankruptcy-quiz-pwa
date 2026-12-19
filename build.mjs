import {readdirSync,readFileSync,writeFileSync,statSync} from 'node:fs';
import {join} from 'node:path';
function walk(d){for(const e of readdirSync(d)){const p=join(d,e);if(statSync(p).isDirectory())walk(p);else if(p.endsWith('.b64')){writeFileSync(p.slice(0,-4),Buffer.from(readFileSync(p,'utf8'),'base64'));console.log('decoded',p);}}}
walk('.');
