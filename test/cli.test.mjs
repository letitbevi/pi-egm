import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {test} from 'node:test';
const cli=fileURLToPath(new URL('./bundle/cli.js',import.meta.resolve('@earendil-works/pi-coding-agent')));
const guard=fileURLToPath(new URL('../src/child-tools.ts',import.meta.url));
const probe=fileURLToPath(new URL('./probe.mjs',import.meta.url));

for(const enabled of [true,false]){
  test(`CLI guard ${enabled?'loads only confined tools':'failure cannot enable unrestricted built-ins'}`,async()=>{
    const directory=await fs.mkdtemp(join(tmpdir(),'egm-cli-'));
    try {
      const env={...process.env,PI_CODING_AGENT_DIR:join(directory,'config')};
      if(enabled)env.PI_EGM_SCRATCH=directory;
      else delete env.PI_EGM_SCRATCH;
      const result=spawnSync(process.execPath,[cli,'--offline','--mode','rpc','--no-session','--no-extensions','--no-mcp','--no-skills','--no-context-files','--no-prompt-templates','--no-themes','--no-tools','--tools','egm_read,egm_grep,egm_find,egm_ls','-e',guard,'-e',probe],{cwd:directory,env,input:'',encoding:'utf8',timeout:10000});
      assert.equal(result.error,undefined);
      const event=result.stderr.split('\n').filter(line=>line.startsWith('{')).map(JSON.parse).find(event=>event.type==='egm_guard_probe');
      if(enabled){
        assert.equal(result.status,0,result.stderr);
        assert.deepEqual(event.active.sort(),['egm_find','egm_grep','egm_ls','egm_read']);
        assert.doesNotMatch(result.stderr,/failed|error/i);
      } else {
        assert.ok(result.status!==0||event.active.length===0,result.stderr);
        assert.match(result.stderr,/scratch storage/);
      }
    } finally {await fs.rm(directory,{recursive:true,force:true});}
  });
}
