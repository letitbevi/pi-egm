// Inspect CLI tool selection without making a model request.
export default function probe(pi) {
  pi.on('session_start',()=>{
    process.stdout.write(JSON.stringify({type:'egm_guard_probe',active:pi.getActiveTools()})+'\n');
  });
}
