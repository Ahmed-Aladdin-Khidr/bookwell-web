import fs from 'node:fs';import {createHash} from 'node:crypto';
const manifest=JSON.parse(fs.readFileSync(new URL('../public/brand/manifest.json',import.meta.url)));
for(const[name,expected]of Object.entries(manifest.files)){const bytes=fs.readFileSync(new URL('../public/brand/'+name,import.meta.url));if(createHash('sha256').update(bytes).digest('hex')!==expected)throw Error('Bookwell brand drift: '+name);}
if(manifest.files['bookwell.svg']!==manifest.files['favicon.svg'])throw Error('Header and favicon vectors differ');
console.log('Verified shared Bookwell header and icon assets.');
