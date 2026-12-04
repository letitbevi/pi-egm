// Deterministic Pi JSON process fixture; makes no model requests.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { DefaultResourceLoader, SettingsManager } from '@earendil-works/pi-coding-agent';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
process.stdin.setEncoding('utf8');
let task = '';
for await (const chunk of process.stdin) task += chunk;
const message = (content, stopReason = 'stop', errorMessage) => {
  console.log(JSON.stringify({type:'message_end',message:{role:'assistant',content,stopReason,errorMessage}}));
};
if (task.startsWith('stream-')) {
  console.log(JSON.stringify({type:'message_start',message:{role:'assistant'}}));
  console.log(JSON.stringify({type:'message_update',assistantMessageEvent:{type:'text_delta',delta:'Partial evidence before interruption.'}}));
  if (task.startsWith('stream-hold:')) {
    writeFileSync(task.slice(12), String(process.pid));
    setInterval(() => {}, 1000);
  } else if (task.startsWith('stream-scratch:')) {
    mkdirSync(`${process.env.PI_EGM_SCRATCH}/snapshot`);
    writeFileSync(`${process.env.PI_EGM_SCRATCH}/snapshot/private.txt`,'private snapshot');
    writeFileSync(task.slice(15),process.env.PI_EGM_SCRATCH);
    setInterval(() => {}, 1000);
  } else if (task === 'stream-timeout') {
    setInterval(() => {}, 1000);
  } else if (task === 'stream-line') {
    process.stdout.write('x'.repeat(128000));
    setInterval(() => {}, 1000);
  } else if (task === 'stream-stdout') {
    process.stdout.write('\n'.repeat(128000));
  } else if (task === 'stream-stderr') {
    setTimeout(() => process.stderr.write('x'.repeat(128000)), 30);
  } else if (task === 'stream-report') {
    console.log(JSON.stringify({type:'message_update',assistantMessageEvent:{type:'text_delta',delta:'x'.repeat(2048)}}));
  } else if (task === 'stream-unicode') {
    console.log(JSON.stringify({type:'message_update',assistantMessageEvent:{type:'text_delta',delta:'\u{1f600}'.repeat(64)}}));
  } else if (task === 'stream-error') {
    message([], 'error', 'provider failed after streaming');
  } else if (task === 'stream-empty-error') {
    message([{type:'text',text:''}], 'error', 'provider failed after streaming');
  } else if (task === 'stream-next-turn') {
    console.log(JSON.stringify({type:'message_start',message:{role:'assistant'}}));
    setInterval(() => {}, 1000);
  }
} else if (task.startsWith('orphan:')) {
  const descendant=spawn(process.execPath,[fileURLToPath(new URL('./descendant.mjs',import.meta.url))],{stdio:'inherit'});
  writeFileSync(task.slice(7),String(descendant.pid));
  process.exit(0);
} else if (task.startsWith('isolation:')) {
  const arg = name => process.argv[process.argv.indexOf(name)+1];
  const loader = new DefaultResourceLoader({
    cwd:process.cwd(), agentDir:task.slice(10),
    settingsManager:SettingsManager.inMemory({}, {projectTrusted:true}),
    noExtensions:true, noSkills:true, noThemes:true, noPromptTemplates:true,
    noContextFiles:process.argv.includes('--no-context-files'),
    systemPrompt:process.argv.includes('--system-prompt') ? arg('--system-prompt') : undefined,
    appendSystemPrompt:process.argv.includes('--append-system-prompt') ? [arg('--append-system-prompt')] : undefined,
  });
  await loader.reload();
  message([{type:'text',text:JSON.stringify({system:loader.getSystemPrompt(), append:loader.getAppendSystemPrompt(), context:loader.getAgentsFiles()})}]);
} else if (task.startsWith('capture:')) {
  writeFileSync(task.slice(8), JSON.stringify({pid:process.pid, args:process.argv.slice(2), prompt:readFileSync(process.argv[process.argv.indexOf('--append-system-prompt')+1], 'utf8')}));
  message([{type:'text',text:'## What this proposes\nComplete first paragraph.\n'}, {type:'text',text:'## How the existing system works, per this document\nComplete second paragraph.\n'}]);
} else if (task === 'tool-then-final') {
  message([{type:'text',text:'Reading target'}], 'toolUse');
  setTimeout(() => message([{type:'text',text:'Complete review after reading.'}]), 20);
} else if (task === 'model-error') {
  message([], 'error', 'fixture provider failure');
} else if (task === 'empty') {
  message([{type:'text',text:''}]);
} else if (task === 'exit-error') {
  console.error('fixture stderr'); process.exit(2);
} else if (task === 'signal') {
  process.kill(process.pid, 'SIGTERM');
} else if (task.startsWith('reason:')) {
  message([{type:'text',text:'Partial review evidence'}], task.slice(7));
} else if (task.startsWith('ignore-term:')) {
  process.on('SIGTERM', () => {});
  writeFileSync(task.slice(12), String(process.pid));
  setInterval(() => {}, 1000);
} else if (task.startsWith('hold:')) {
  writeFileSync(task.slice(5), String(process.pid));
  setInterval(() => {}, 1000);
} else {
  message([{type:'text',text:task}]);
}
