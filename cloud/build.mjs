// Assemble the existing app and QR library into a self-contained Worker.

import {readdirSync,readFileSync,writeFileSync,mkdirSync,cpSync} from 'node:fs';
import {resolve,join,extname} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const target=process.argv[2];
if(!target)throw Error('Provide a build directory.');
const types={'.css':'text/css','.html':'text/html','.js':'text/javascript','.ttf':'font/ttf','.png':'image/png','.svg':'image/svg+xml','.webp':'image/webp','.webmanifest':'application/manifest+json'};
const assets={};
function collect(dir,rel=''){
 for(const f of readdirSync(dir,{withFileTypes:true})){
  const name=rel+'/'+f.name,file=join(dir,f.name);
  if(f.isDirectory())collect(file,name);
  else if(f.isFile()&&types[extname(name)])assets[name]=[types[extname(name)],readFileSync(file).toString('base64')];
 }
}
collect(join(root,'public'));
const lib=join(root,'vendor/QRCode');
const encoder=readdirSync(lib).filter(f=>f.endsWith('.js')).map(name=>
 JSON.stringify('./'+name.slice(0,-3))+':(module,require)=>{\n'+readFileSync(join(lib,name),'utf8')+'\n}'
).join(',\n');
const parts=['matching','store','accounts','market','worker'].map(name=>readFileSync(name==='matching'?join(root,'public/matching.js'):join(root,'cloud',name+'.mjs'),'utf8')
 .replace(/^(?:import .*|export \{.*)$/gm,'').replace(/^export function /gm,'function '));
const code=[
 'const qrModules={'+encoder+'},cache={};',
 'function load(name){if(!cache[name]){const mod={exports:{}};qrModules[name](mod,load);cache[name]=mod.exports}return cache[name]}',
 ...parts,
 'const assets='+JSON.stringify(assets)+';',
 'export default wrap(assets,load("./index"));\n'
].join('\n');
mkdirSync(resolve(target,'worker'),{recursive:true});
cpSync(join(root,'cloud/drizzle'),resolve(target,'drizzle'),{recursive:true});
writeFileSync(resolve(target,'worker/index.js'),code);
console.log('Bundled '+Object.keys(assets).length+' public assets and the campus API.');
