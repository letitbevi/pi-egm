import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {tmpdir,homedir} from 'node:os';
import {join,resolve} from 'node:path';
import {beforeEach,afterEach,test,mock} from 'node:test';
import {createFilePolicy,snapshotPath} from '../src/filesystem.ts';
import childTools from '../src/child-tools.ts';

let directory, project, bundle, policy, oldCwd, oldScratch;
beforeEach(async()=>{
  directory=await fs.realpath(await fs.mkdtemp(join(tmpdir(),'egm-files-test-')));
  project=join(directory,'project'); bundle=join(directory,'bundle');
  await fs.mkdir(project);await fs.mkdir(bundle);
  await fs.writeFile(join(project,'design.md'),'Design fixture\nSearchable baseline\n');
  await fs.writeFile(join(bundle,'persona.md'),'Persona fixture');
  await fs.writeFile(join(directory,'secret.txt'),'OUTSIDE_SECRET');
  policy=await createFilePolicy(project,bundle);
  oldCwd=process.cwd();
  oldScratch=process.env.PI_EGM_SCRATCH;
  process.env.PI_EGM_SCRATCH=directory;
});
afterEach(async()=>{mock.restoreAll();process.chdir(oldCwd);if(oldScratch===undefined)delete process.env.PI_EGM_SCRATCH;else process.env.PI_EGM_SCRATCH=oldScratch;await fs.rm(directory,{recursive:true,force:true});});

test('allows project and bundled files, with private copies',async()=>{
  for(const input of ['design.md',join(bundle,'persona.md')]) {
    const snapshot=await snapshotPath(input,project,policy);
    assert.equal(await fs.readFile(snapshot.path,'utf8'),await fs.readFile(resolve(project,input),'utf8'));
    if(process.platform!=='win32')assert.equal((await fs.stat(snapshot.path)).mode&0o777,0o600);
    await fs.rm(snapshot.directory,{recursive:true});
  }
});
test('rejects absolute and relative escapes, including sibling prefix collisions',async()=>{
  const sibling=join(directory,'project-secret');await fs.mkdir(sibling);await fs.writeFile(join(sibling,'file'),'SECRET');
  for(const input of ['../secret.txt',join(directory,'secret.txt'),join(sibling,'file')])await assert.rejects(snapshotPath(input,project,policy),/outside/);
});
test('rejects home and filesystem roots',async()=>{
  await assert.rejects(createFilePolicy(homedir(),bundle),/project directory/);
  await assert.rejects(createFilePolicy(resolve(project,'/'),bundle),/project directory/);
});
test('rejects symlink escapes and hard links',async()=>{
  await fs.symlink(join(directory,'secret.txt'),join(project,'link.txt'));
  await fs.link(join(directory,'secret.txt'),join(project,'hard.txt'));
  await assert.rejects(snapshotPath('link.txt',project,policy),/outside/);
  await assert.rejects(snapshotPath('hard.txt',project,policy),/single-link/);
});
test('sensitive files and symlinks are omitted from recursive snapshots',async()=>{
  for(const name of ['.env','.env.local','auth.json','private.pem','.npmrc'])await fs.writeFile(join(project,name),'SECRET');
  await fs.mkdir(join(project,'.git'));await fs.writeFile(join(project,'.git','config'),'SECRET');
  await fs.symlink(join(directory,'secret.txt'),join(project,'link.txt'));
  for(const name of ['.env','auth.json','.git/config'])await assert.rejects(snapshotPath(name,project,policy),/sensitive/);
  const snapshot=await snapshotPath('.',project,policy);
  assert.deepEqual(await fs.readdir(snapshot.path),['design.md']);
  await fs.rm(snapshot.directory,{recursive:true});
});
test('refuses oversized files rather than returning a silent partial snapshot',async()=>{
  await fs.writeFile(join(project,'large'),Buffer.alloc(4*1024*1024+1));
  await assert.rejects(snapshotPath('large',project,policy),/file-size limit/);
});
test('refuses a subtree exceeding the total snapshot byte budget',async()=>{
  for(let i=0;i<9;i++) {
    const handle=await fs.open(join(project,`large-${i}`),'w');
    await handle.truncate(4*1024*1024);await handle.close();
  }
  await assert.rejects(snapshotPath('.',project,policy),/file-size limit/);
});
test('refuses a subtree exceeding the traversal budget',async()=>{
  for(let i=0;i<5001;i++)await fs.writeFile(join(project,`empty-${i}`),'');
  await assert.rejects(snapshotPath('.',project,policy),/file limit/);
});
test('detects a file replaced by a symlink between inspection and open',async()=>{
  const open=fs.open;
  mock.method(fs,'open',async(path,...args)=>{
    if(path===join(project,'design.md')){
      await fs.unlink(path);await fs.symlink(join(directory,'secret.txt'),path);
    }
    return open(path,...args);
  });
  await assert.rejects(snapshotPath('design.md',project,policy));
});
test('cancellation interrupts snapshot creation',async()=>{
  await assert.rejects(snapshotPath('.',project,policy,AbortSignal.abort()),/abort/i);
});
test('all four registered tools enforce restrictions and read allowed content',async()=>{
  process.chdir(project);
  const tools=[];
  await childTools({registerTool:tool=>tools.push(tool)});
  assert.deepEqual(tools.map(t=>t.name),['egm_read','egm_grep','egm_find','egm_ls']);
  const argumentsFor={egm_read:{path:'design.md'},egm_grep:{pattern:'Searchable'},egm_find:{pattern:'*.md'},egm_ls:{}};
  for(const tool of tools){
    await assert.rejects(tool.execute('blocked',{...argumentsFor[tool.name],path:join(directory,'secret.txt')},undefined,undefined,{cwd:project}),/outside/);
    const result=await tool.execute('allowed',argumentsFor[tool.name],undefined,undefined,{cwd:project});
    assert.ok(result.content.some(c=>c.type==='text'&&/Design|Searchable|design.md/.test(c.text)),tool.name);
    assert.ok(!result.content.some(c=>c.type==='text'&&c.text.includes('OUTSIDE_SECRET')));
  }
});
