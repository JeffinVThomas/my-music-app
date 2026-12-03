import assert from 'node:assert/strict';
import test from 'node:test';
import { cleanArtist, cleanTitle } from './clean-title.mjs';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import * as url from 'node:url';
import { SyntheticModule, SourceTextModule, createContext } from 'node:vm';
const original = new URL('./upload.mjs', import.meta.url).href;
const source = (await fs.readFile(new URL(original), 'utf8'))
  .replace(/^main\(\)\.catch/m, 'export const completion = main().catch');
const live=url.fileURLToPath(new URL('./manifest.json',original));
const preview=url.fileURLToPath(new URL('./manifest.preview.json',original));
async function run(dry,fail=false,renamed=false) {
  const files=new Map([[live,'previous']]), log=[];
  const audio=Buffer.from('fake-track');
  const knownKey='tracks/old-file-'+crypto.createHash('sha256').update(audio).digest('hex').slice(0,12)+'.mp3';
  const process={argv:['node','upload',...(dry?['--dry-run']:[])],env:{SONGS_DIR:'fixture',B2_ENDPOINT:'https://sample.invalid',B2_REGION:'mock',B2_BUCKET:'fixture',B2_KEY_ID:'test',B2_APPLICATION_KEY:'mock'},exitCode:0};
  const context=createContext({process,console:{log:(...x)=>log.push(x.join(' ')),error:(...x)=>log.push(x.join(' '))},URL,setTimeout:(f)=>queueMicrotask(f)});
  let puts=0;
  class List{} class Put{}
  const modules={
    'dotenv/config':{},
    'node:crypto':{default:crypto},
    'node:path':{default:path},
    'node:url':{fileURLToPath:url.fileURLToPath},
    'node:fs':{default:{createReadStream:()=>Readable.from([audio])}},
    'node:fs/promises':{default:{
      readdir:async()=>[{name:'a.mp3',isDirectory:()=>false},{name:'b.mp3',isDirectory:()=>false}],
      stat:async()=>({size:audio.length}),
      writeFile:async(p,data)=>{ files.set(p,data); },
      rename:async(a,b)=>{ files.set(b,files.get(a)); files.delete(a); },
      rm:async(p)=>{ files.delete(p); },
    }},
    'music-metadata':{parseFile:async()=>({common:{},format:{}})},
    '@aws-sdk/client-s3':{ListObjectsV2Command:List,PutObjectCommand:Put,S3Client:class{async send(c){
      if(dry) throw new Error('unexpected B2 call');
      if(c instanceof List) return {Contents:renamed?[{Key:knownKey,Size:audio.length}]:[]};
      puts++;
      if(fail) throw new Error('simulated failure');
    }}}
  };
  const m=new SourceTextModule(source,{context,initializeImportMeta(meta){meta.url=original;}});
  await m.link(async(id)=>{
    const exports=modules[id]; if(!exports) throw new Error('unexpected module '+id);
    return new SyntheticModule(Object.keys(exports),function(){
      for(const [k,v] of Object.entries(exports)) this.setExport(k,v);
    },{context});
  });
  await m.evaluate();
  await m.namespace.completion;
  return {process,files,log,puts,knownKey};
}

test('preview stays separate and deduplicates identical audio', async () => {
  const result = await run(true);
  assert.equal(result.process.exitCode, 0, result.log.join('|'));
  assert.equal(result.files.get(live), 'previous');
  assert.equal(JSON.parse(result.files.get(preview)).length, 1);
  assert.equal(result.puts, 0);
});

test('upload failure retries and keeps the last complete manifest', async () => {
  const result = await run(false, true);
  assert.equal(result.process.exitCode, 1);
  assert.equal(result.puts, 3);
  assert.equal(result.files.get(live), 'previous');
});

test('renamed source keeps its existing storage key', async () => {
  const result = await run(false, false, true);
  assert.equal(result.process.exitCode, 0, result.log.join('|'));
  assert.equal(result.puts, 0);
  assert.equal(JSON.parse(result.files.get(live))[0].b2_key, result.knownKey);
});

test('title and artist cleanup preserves real words while removing known tags', () => {
  assert.equal(cleanTitle('02 - River Running [www.example.com]'), 'River Running');
  assert.equal(cleanArtist('Roger Waters [www.example.com]'), 'Roger Waters');
  assert.equal(cleanArtist('Unknown'), null);
});
