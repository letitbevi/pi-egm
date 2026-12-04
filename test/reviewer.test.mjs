import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import fs from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, mock, test } from 'node:test';
import { runReviewer } from '../src/reviewer.ts';

let directory;
let originalScript;
let context;
beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'pi-egm-test-'));
  originalScript = process.argv[1];
  process.argv[1] = fileURLToPath(new URL('./child.mjs', import.meta.url));
  context = {cwd:directory, egmRoot:fileURLToPath(new URL('../vendor/egm/', import.meta.url)), outputDir:join(directory,'reports'), model:'test/model', thinking:'low'};
});
afterEach(() => { mock.restoreAll(); process.argv[1] = originalScript; rmSync(directory, {recursive:true, force:true}); });
test('fresh process omits parent state and discovered resources and preserves all text blocks', async () => {
  const capture = join(directory, 'invocation.json');
  const result = await runReviewer({reviewer:'egm-comprehension', task:`capture:${capture}`}, context);
  assert.equal(result.status, 'completed');
  const invocation = JSON.parse(readFileSync(capture, 'utf8'));
  assert.notEqual(invocation.pid, process.pid);
  for (const flag of ['--no-session','--no-extensions','--no-mcp','--no-skills','--no-prompt-templates','--no-themes','--no-context-files']) assert.ok(invocation.args.includes(flag));
  for (const flag of ['--resume','--continue','--session','--fork']) assert.ok(!invocation.args.includes(flag));
  assert.equal(invocation.args[invocation.args.indexOf('--tools')+1], 'egm_read,egm_grep,egm_find,egm_ls');
  assert.ok(invocation.args.includes('--no-tools'));
  assert.match(invocation.args[invocation.args.indexOf('-e')+1], /child-tools.ts$/);
  assert.equal(invocation.args[invocation.args.indexOf('--model')+1], 'test/model');
  assert.equal(invocation.args[invocation.args.indexOf('--thinking')+1], 'low');
  assert.ok(invocation.args.includes('--system-prompt'));
  assert.match(invocation.prompt, /agents\/comprehension.md/);
  assert.equal(readFileSync(result.reportPath, 'utf8'), result.text);
  assert.match(result.text, /Complete first paragraph/);
  assert.match(result.text, /Complete second paragraph/);
  assert.ok(!existsSync(invocation.args[invocation.args.indexOf('--append-system-prompt')+1]));
});
test('repeated and concurrent reviewers have different processes and never overwrite reports', async () => {
  const results = await Promise.all(['first report','second report'].map(task => runReviewer({reviewer:'egm-style',task}, context)));
  assert.ok(results.every(r => r.status === 'completed'));
  assert.notEqual(results[0].pid, results[1].pid);
  assert.notEqual(results[0].reportPath, results[1].reportPath);
  assert.equal(readFileSync(results[0].reportPath,'utf8'), 'first report');
  assert.equal(readFileSync(results[1].reportPath,'utf8'), 'second report');
});
test('waits for final report after a tool-calling message', async () => {
  const result = await runReviewer({reviewer:'egm-style', task:'tool-then-final'}, context);
  assert.equal(result.status,'completed');
  assert.equal(result.text,'Complete review after reading.');
});
for (const task of ['model-error','empty','exit-error','signal']) {
  test(`fails closed for ${task} without writing a success report`, async () => {
    const result = await runReviewer({reviewer:'egm-style',task}, context);
    assert.equal(result.status,'failed');
    assert.ok(result.error);
    assert.deepEqual(readdirSync(context.outputDir), []);
  });
}
test('rejects a missing persona before spawning', async () => {
  const result = await runReviewer({reviewer:'egm-style',task:'not run'}, {...context,egmRoot:join(directory,'missing')});
  assert.equal(result.status,'failed');
  assert.match(result.error,/ENOENT/);
});
test('cancellation terminates the child and writes no report', async () => {
  const started = join(directory,'started');
  const controller = new AbortController();
  const pending = runReviewer({reviewer:'egm-style',task:`hold:${started}`},{...context,signal:controller.signal});
  const deadline = Date.now()+5000;
  while (!existsSync(started) && Date.now()<deadline) await new Promise(resolve => setTimeout(resolve,10));
  controller.abort();
  const result = await pending;
  assert.ok(existsSync(started));
  assert.equal(result.status,'aborted');
  assert.deepEqual(readdirSync(context.outputDir), []);
});
test('already-aborted dispatch never starts a process', async () => {
  const result = await runReviewer({reviewer:'egm-style',task:'not run'},{...context,signal:AbortSignal.abort()});
  assert.equal(result.status,'aborted');
  assert.ok(!existsSync(context.outputDir));
});

for (const reason of ['length', 'pending', 'deferred', 'toolUse', 'aborted', 'error']) {
  test(`rejects ${reason} while preserving incomplete evidence`, async () => {
    const result = await runReviewer({reviewer:'egm-style', task:`reason:${reason}`}, context);
    assert.equal(result.status, 'failed');
    assert.equal(result.text, 'Partial review evidence');
    assert.equal(readFileSync(result.reportPath, 'utf8'), result.text);
    assert.match(result.error, new RegExp(reason));
  });
}

test('large task travels intact over stdin, beyond common argv limits', async () => {
  const task = 'Unbounded review material\n'.repeat(32000);
  const result = await runReviewer({reviewer:'egm-style', task}, context);
  assert.equal(result.status, 'completed', result.error);
  assert.equal(result.text, task);
  assert.equal(readFileSync(result.reportPath, 'utf8'), task);
});

for (const scope of ['global', 'project']) {
  test(`Pi resource loader excludes ${scope} SYSTEM, APPEND_SYSTEM and context files`, async () => {
    const agentDir = join(directory, 'config');
    const projectDir = join(directory, '.pi');
    await fs.mkdir(agentDir);
    await fs.mkdir(projectDir);
    const root = scope === 'global' ? agentDir : projectDir;
    for (const name of ['SYSTEM.md', 'APPEND_SYSTEM.md', 'AGENTS.md', 'CLAUDE.md']) {
      await fs.writeFile(join(root, name), `HIDDEN_${scope}_${name}`);
    }
    await fs.writeFile(join(directory, 'AGENTS.md'), 'HIDDEN_project_root');
    const result = await runReviewer({reviewer:'egm-style', task:`isolation:${agentDir}`}, context);
    assert.equal(result.status, 'completed');
    assert.doesNotMatch(result.text, /HIDDEN_/);
    const prompts = JSON.parse(result.text);
    assert.match(prompts.system, /read-only reviewer/);
    assert.match(prompts.append.join('\n'), /agents\/style.md/);
    assert.deepEqual(prompts.context, {agentsFiles:[]});
  });
}

test('invalid output destination fails before starting a reviewer', async () => {
  writeFileSync(context.outputDir, 'occupied');
  const capture = join(directory, 'must-not-start');
  const result = await runReviewer({reviewer:'egm-style', task:`capture:${capture}`}, context);
  assert.equal(result.status, 'failed');
  assert.ok(!existsSync(capture));
});

test('write failure returns all generated text for recovery', async () => {
  const open = fs.open;
  mock.method(fs, 'open', async (...args) => {
    const handle = await open(...args);
    mock.method(handle, 'writeFile', async () => { throw new Error('fixture disk full'); });
    return handle;
  });
  const result = await runReviewer({reviewer:'egm-style', task:'Complete report survives disk failure'}, context);
  assert.equal(result.status, 'failed');
  assert.match(result.error, /disk full/);
  assert.equal(result.text, 'Complete report survives disk failure');
  assert.equal(result.reportPath, undefined);
});

test('cancellation during persistence preserves text without reporting success', async () => {
  const controller = new AbortController();
  const open = fs.open;
  mock.method(fs, 'open', async (...args) => {
    const handle = await open(...args);
    const write = handle.writeFile.bind(handle);
    mock.method(handle, 'writeFile', async (...writeArgs) => {
      await write(...writeArgs);
      controller.abort();
    });
    return handle;
  });
  const result = await runReviewer({reviewer:'egm-style', task:'Evidence at cancellation'}, {...context, signal:controller.signal});
  assert.equal(result.status, 'aborted');
  assert.equal(result.text, 'Evidence at cancellation');
  assert.equal(readFileSync(result.reportPath, 'utf8'), result.text);
});

test('cleanup failure cannot hide a saved report', async () => {
  const remove = fs.rm;
  let scratch;
  mock.method(fs, 'rm', async (path, ...args) => {
    if (path.includes('pi-egm-prompt-')) { scratch = path; throw new Error('fixture cleanup denied'); }
    return remove(path, ...args);
  });
  const result = await runReviewer({reviewer:'egm-style', task:'Preserved report'}, context);
  assert.equal(result.status, 'completed');
  assert.equal(readFileSync(result.reportPath, 'utf8'), result.text);
  assert.match(result.warnings.join('\n'), /cleanup denied/);
  await remove(scratch, {recursive:true, force:true});
});

test('SIGTERM-resistant child is killed and reaped on cancellation', {timeout:12000}, async () => {
  const started = join(directory, 'started');
  const controller = new AbortController();
  const pending = runReviewer({reviewer:'egm-style', task:`ignore-term:${started}`}, {...context, signal:controller.signal});
  const deadline = Date.now()+5000;
  while (!existsSync(started) && Date.now()<deadline) await new Promise(resolve => setTimeout(resolve,10));
  controller.abort();
  const result = await pending;
  assert.ok(existsSync(started));
  assert.equal(result.status, 'aborted');
  assert.throws(() => process.kill(result.pid, 0), {code:'ESRCH'});
});
