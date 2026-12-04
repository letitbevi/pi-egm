// Deterministic Pi JSON process fixture; makes no model requests.
import { readFileSync, writeFileSync } from 'node:fs';
import { DefaultResourceLoader, SettingsManager } from '@earendil-works/pi-coding-agent';
process.stdin.setEncoding('utf8');
let task = '';
for await (const chunk of process.stdin) task += chunk;
const message = (content, stopReason = 'stop', errorMessage) => {
  console.log(JSON.stringify({type:'message_end',message:{role:'assistant',content,stopReason,errorMessage}}));
};
if (task.startsWith('isolation:')) {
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
