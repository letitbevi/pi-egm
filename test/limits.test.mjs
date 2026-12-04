import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {existsSync, readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {beforeEach, afterEach, test} from 'node:test';
import {runReviewer} from '../src/reviewer.ts';
import {DEFAULT_LIMITS} from '../src/process.ts';

let directory, script, context;
beforeEach(async()=>{
  directory=await fs.mkdtemp(join(tmpdir(),'egm-limits-'));
  script=process.argv[1];
  process.argv[1]=fileURLToPath(new URL('./child.mjs',import.meta.url));
  context={cwd:directory,egmRoot:fileURLToPath(new URL('../vendor/egm/',import.meta.url)),outputDir:join(directory,'reports'),model:'test/model',limits:{...DEFAULT_LIMITS,timeoutMs:2000,stopGraceMs:50}};
});
afterEach(async()=>{process.argv[1]=script;await fs.rm(directory,{recursive:true,force:true});});

for(const [task,limits,error] of [
  ['stream-timeout',{},/deadline/],
  ['stream-line',{lineBytes:8192},/event-size/],
  ['stream-stdout',{outputBytes:16384},/output limit/],
  ['stream-stderr',{outputBytes:16384},/output limit/],
  ['stream-report',{reportBytes:128},/report-size/],
  ['stream-unicode',{reportBytes:129},/report-size/],
  ['stream-error',{},/provider failed/],
  ['stream-empty-error',{},/provider failed/],
  ['stream-next-turn',{},/deadline/],
]) {
  test(`${task} fails closed and saves streamed partial evidence`, async()=>{
    const result=await runReviewer({reviewer:'egm-style',task},{...context,limits:{...context.limits,...limits}});
    assert.equal(result.status,'failed');
    assert.match(result.error,error);
    assert.match(result.text,/Partial evidence before interruption/);
    assert.equal(await fs.readFile(result.reportPath,'utf8'),result.text);
    assert.ok(Buffer.byteLength(result.text)<=(limits.reportBytes??context.limits.reportBytes));
    assert.ok(!result.text.includes('\ufffd'));
  });
}

test('cancellation saves partial text before message_end',async()=>{
  const started=join(directory,'started');
  const controller=new AbortController();
  const pending=runReviewer({reviewer:'egm-style',task:`stream-hold:${started}`},{...context,signal:controller.signal});
  const deadline=Date.now()+5000;
  while(!existsSync(started)&&Date.now()<deadline) await new Promise(resolve=>setTimeout(resolve,10));
  controller.abort();
  const result=await pending;
  assert.ok(existsSync(started));
  assert.equal(result.status,'aborted');
  assert.match(result.text,/Partial evidence/);
  assert.equal(await fs.readFile(result.reportPath,'utf8'),result.text);
});

test('task size is rejected before dispatch',async()=>{
  const result=await runReviewer({reviewer:'egm-style',task:'x'.repeat(1025)},{...context,limits:{...context.limits,taskBytes:1024}});
  assert.equal(result.status,'failed');
  assert.match(result.error,/task-size/);
  assert.equal(result.pid,undefined);
  assert.ok(!existsSync(context.outputDir));
});

test('timeout removes private snapshots left by a killed child',async()=>{
  const path=join(directory,'scratch-path');
  const result=await runReviewer({reviewer:'egm-style',task:`stream-scratch:${path}`},context);
  assert.equal(result.status,'failed');
  assert.match(result.error,/deadline/);
  assert.ok(!existsSync(readFileSync(path,'utf8')));
  assert.equal(await fs.readFile(result.reportPath,'utf8'),result.text);
});

test('three concurrent calls are allowed, fourth rejected, slots released after cancellation',{timeout:12000},async()=>{
  const controllers=Array.from({length:3},()=>new AbortController());
  const started=controllers.map((_,i)=>join(directory,String(i)));
  const pending=controllers.map((controller,i)=>runReviewer({reviewer:'egm-style',task:`stream-hold:${started[i]}`},{...context,signal:controller.signal,limits:{...context.limits,timeoutMs:8000}}));
  const deadline=Date.now()+5000;
  while(!started.every(existsSync)&&Date.now()<deadline)await new Promise(resolve=>setTimeout(resolve,10));
  const overflow=await runReviewer({reviewer:'egm-style',task:'must not run'},context);
  assert.equal(overflow.status,'failed');
  assert.match(overflow.error,/concurrency/);
  assert.equal(overflow.pid,undefined);
  for(const controller of controllers) controller.abort();
  const results=await Promise.all(pending);
  assert.ok(started.every(existsSync));
  assert.equal(new Set(results.map(result=>result.pid)).size,3);
  assert.ok(results.every(result=>result.status==='aborted'));
  const next=await runReviewer({reviewer:'egm-style',task:'slot released'},context);
  assert.equal(next.status,'completed');
});

test('failed setup releases the concurrency slot',async()=>{
  for(let i=0;i<4;i++) {
    const result=await runReviewer({reviewer:'egm-style',task:'missing'}, {...context,egmRoot:join(directory,'missing')});
    assert.match(result.error,/ENOENT/);
  }
  assert.equal((await runReviewer({reviewer:'egm-style',task:'available'},context)).status,'completed');
});

test('deadline terminates descendants holding pipes after the parent exits',{skip:process.platform==='win32',timeout:6000},async()=>{
  const started=join(directory,'descendant');
  const result=await runReviewer({reviewer:'egm-style',task:`orphan:${started}`},context);
  assert.equal(result.status,'failed');
  assert.match(result.error,/deadline/);
  const pid=Number(readFileSync(started,'utf8'));
  await new Promise(resolve=>setTimeout(resolve,100));
  assert.throws(()=>process.kill(pid,0),{code:'ESRCH'});
});
