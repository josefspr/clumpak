'use strict';
importScripts('zip.js','wasm/mcxarray.js','wasm/mcx.js','wasm/mcl.js');
const factories={mcxarray:create_mcxarray,mcx:create_mcx,mcl:create_mcl};
const binaries={};
async function run(tool,args,input) {
  if(!binaries[tool]){
    const response=await fetch('wasm/'+tool+'.wasm');
    if(!response.ok) throw Error('Unable to load '+tool+' ('+response.status+')');
    binaries[tool]=new Uint8Array(await response.arrayBuffer());
  }
  const messages=[];
  const mod=await factories[tool]({noInitialRun:true,thisProgram:tool,wasmBinary:binaries[tool],
    print:()=>{},printErr:s=>messages.push(s)});
  mod.FS.writeFile('input',input);
  const rc=mod.callMain(args);
  if(rc || !mod.FS.analyzePath('output').exists) throw Error(tool+' failed. '+messages.slice(-4).join(' '));
  return mod.FS.readFile('output',{encoding:'utf8'});
}

// Match MCLAccessor.pm, including the first-row fallback and no-cutoff sentinel.
function cutoff(table,n){
  let previous;
  for(const line of table.split('\n')){
    const a=line.trim().split(/\s+/);
    if(a.length!==15 || !/^\d+$/.test(a[0])) continue;
    if(+a[3]>10 || +a[9]<n/2) return previous??Number(a[14]);
    previous=Number(a[14]);
  }
  return -1;
}
function clusters(output,rows){
  const blocks=output.split(/\bbegin\s+/)[1].split('$').slice(0,-1);
  return blocks.map(block=>{
    const ids=block.trim().split(/\s+/).slice(1).map(Number);
    const sorted=[...ids].sort((a,b)=>a-b);
    let sum=0,count=0;
    for(let i=0;i<sorted.length;i++) for(let j=i+1;j<sorted.length;j++){
      sum+=rows[sorted[i]][sorted[j]];count++;
    }
    const mean=count?Number((sum/count).toPrecision(15)):0;
    return {ids,mean};
  });
}
async function processMatrix(text,label,folder){
  const lines=text.trim().split(/\r?\n/).map(s=>s.trim().split(/\s+/));
  const rows=lines.map(r=>r.map(Number));
  const tsv=lines.map(r=>r.join('\t')+'\n').join('');
  const matrix=await run('mcxarray',['-co','0','-data','input','-write-data','output'],tsv);
  const table=await run('mcx',['query','-imx','input','-vary-threshold','0.5/1.0/50','-o','output'],matrix);
  const cut=cutoff(table,rows.length);
  const args=['input','-I','2'];
  if(cut!==-1) args.push('-tf','gq('+cut+'), add(-'+cut+')');
  const output=await run('mcl',[...args,'-o','output'],matrix);
  const groups=clusters(output,rows);
  folder.file('clumppPairMatrixChoped',tsv);
  folder.file('mcxtable',table);
  folder.file('MCL.out',output);
  folder.file('MCL.clusters',groups.map(g=>g.ids.join(' ')+'\t\t'+g.mean+'\n').join(''));
  groups.sort((a,b)=>b.ids.length-a.ids.length || b.mean-a.mean);
  return groups.map((g,i)=>[label,cut===-1?'None':cut,
    i===0?'Major':g.ids.length>=Math.floor(rows.length*0.1)?'Minor':'Filtered',
    g.ids.length+'/'+rows.length,g.mean,[...g.ids].sort((a,b)=>a-b).join(' ')]);
}
async function analyze(file){
  const zip=new JSZip(), summary=[], entries=[];
  if(/\.zip$/i.test(file.name)){
    const src=await JSZip.loadAsync(await file.arrayBuffer());
    for(const entry of Object.values(src.files)){
      const match=entry.name.match(/(?:^|\/)K=(\d+)\/CLUMPP\.files\/ClumppPairMatrix$/i);
      if(match) entries.push({label:'K='+match[1],read:()=>entry.async('string')});
    }
    entries.sort((a,b)=>a.label.localeCompare(b.label,'en',{numeric:true}));
    if(!entries.length) throw Error('No ClumppPairMatrix found. Choose a completed server ZIP or one plain matrix.');
  }else entries.push({label:'Matrix',read:()=>file.text()});
  const used=new Set();
  for(const {label,read} of entries){
    if(used.has(label)) throw Error('Multiple jobs contain '+label+'. Select one server job at a time.');
    used.add(label);
    self.postMessage({progress:'Clustering '+label+'…'});
    const dir=zip.folder(label);
    const text=await read();
    dir.file('CLUMPP.files/ClumppPairMatrix',text);
    summary.push(...await processMatrix(text,label,dir.folder('MCL.files')));
  }
  zip.file('summary.tsv',['Group\tCutoff\tMode\tRuns\tMean similarity\tRun indices',...summary.map(r=>r.join('\t'))].join('\n')+'\n');
  return {summary,blob:await zip.generateAsync({type:'blob',compression:'DEFLATE'})};
}
self.onmessage=async e=>{
  try{self.postMessage(await analyze(e.data))}
  catch(error){self.postMessage({error:error.message||String(error)})}
};
