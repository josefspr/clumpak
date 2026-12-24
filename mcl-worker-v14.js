'use strict';
importScripts('figures-v12.js','wasm/distruct.js');
importScripts('modes-v14.js');
importScripts('zip.js','pipeline-v13.1.js','wasm/clumpp.js','wasm/mcxarray.js','wasm/mcx.js','wasm/mcl.js');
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
  const table=settings.threshold!==null?null:await run('mcx',['query','-imx','input','-vary-threshold','0.5/1.0/50','-o','output'],matrix);
  const cut=settings.threshold??cutoff(table,rows.length);
  const args=['input','-I','2'];
  if(cut!==-1) args.push('-tf','gq('+cut+'), add(-'+cut+')');
  const output=await run('mcl',[...args,'-o','output'],matrix);
  const groups=clusters(output,rows);
  folder.file('clumppPairMatrixChoped',tsv);
  if(table!==null)folder.file('mcxtable',table);
  folder.file('MCL.out',output);
  folder.file('MCL.clusters',groups.map(g=>g.ids.join(' ')+'\t\t'+g.mean+'\n').join(''));
  groups.sort((a,b)=>b.ids.length-a.ids.length || b.mean-a.mean);
  return groups.map((g,i)=>[label,cut===-1?'None':cut,
    i===0?'Major':g.ids.length>=Math.floor(rows.length*settings.fraction)?'Minor':'Filtered',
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
  try{self.postMessage(await (e.data.structure ? pipeline(e.data.structure,e.data.labels,e.data.format,e.data.popFile,e.data.options,e.data.draw,e.data.colors) : analyze(e.data)))}
  catch(error){self.postMessage({error:error.message||String(error)})}
};

async function align(dir,k,c,r){
  const input=await dir.file('ClumppIndFile').async('string');
  // With one run there are no pairs to align. Mirror the Perl K=1 shortcut.
  if(k===1 || r===1){
    dir.file('ClumppIndFile.output',input.split('\n').slice(0,c).join('\n')+'\n');
    return ('1.000 '.repeat(r)+'\n').repeat(r);
  }
  if(!binaries.clumpp){
    const response=await fetch('wasm/clumpp.wasm');
    if(!response.ok) throw Error('CLUMPP download failed ('+response.status+')');
    binaries.clumpp=new Uint8Array(await response.arrayBuffer());
  }
  const messages=[];
  const capture=line=>{if(messages.length>=10)messages.shift();messages.push(line)};
  const mod=await create_clumpp({noInitialRun:true,thisProgram:'CLUMPP',
    wasmBinary:binaries.clumpp,print:capture,printErr:capture});
  const name='ClumppIndFile', param='clumpp.paramfile';
  mod.FS.writeFile(name,input);
  mod.FS.writeFile(param,await dir.file(param).async('string'));
  const rc=mod.callMain([param,'-i',name,'-o',name+'.output','-j',name+'.misc',
    '-c',String(c),'-m',String(settings.method),'-k',String(k),'-r',String(r)]);
  if(rc || !mod.FS.analyzePath(name+'.misc').exists)
    throw Error('CLUMPP failed for K='+k+'. '+messages.join(' '));
  for(const path of [name+'.output',name+'.misc','arabid.perm_datafile']){
    if(mod.FS.analyzePath(path).exists) dir.file(path,mod.FS.readFile(path));
  }
  const lines=mod.FS.readFile(name+'.misc',{encoding:'utf8'}).split('\n').map(s=>s.trim()).filter(Boolean);
  const start=lines.findIndex(s=>s.includes("The pairwise G' values for each pair of runs where the cluster"));
  if(start<0 || lines.length<start+2+r) throw Error('Missing CLUMPP pairwise values for K='+k);
  return lines.slice(start+2,start+2+r).join('\n')+'\n';
}

async function pipeline(file,labelFile,format,popFile,options,draw,colors){
  self.postMessage({progress:'Validating input files and computational settings…'});
  validateUploads(file,labelFile,popFile,draw,colors);
  configure(options);
  if(draw && draw.size>1048576)throw Error('Choose a plain text drawparams file under 1 MB.');
  const graphic=draw?readDraw(await checkedText(draw)):null;
  if(!['structure','admixture'].includes(format))throw Error('Select STRUCTURE or ADMIXTURE.');

  self.postMessage({progress:format==='admixture'?'Reading Q matrices…':'Reading STRUCTURE runs…'});
  const {zip,summary:inputs,groups,names}=await prepare(file,true,format,popFile);
  const custom=names?parseLabels(names):format!=='admixture' && labelFile?parseLabels(await checkedText(labelFile)):null;
  if(colors && colors.size>1048576)throw Error('Choose a colors text file under 1 MB.');
  const {palette,warning:colorWarning}=colors?readColors(await checkedText(colors),Math.max(...groups.keys()),graphic):{};
  if(colors)zip.file('colors-upload.txt',await colors.arrayBuffer());
  if(palette)zip.file('colors_file.txt.Sorted',palette);
  if(colorWarning)zip.file('colors-warning.txt',colorWarning);
  const reduced=inputs.filter(([k,c,r])=>effectiveRepeats(k,c,r)!==settings.repeats);
  const warning=[colorWarning,reduced.length?'LargeKGreedy repeats reduced to 2,000 by the server workload rule for '+reduced.map(([k])=>'K='+k).join(', ')+'.':''].filter(Boolean).join(' ');
  if(reduced.length){
    zip.file('workload-warning.txt',warning);
    settings.effectiveRepeatsByK=Object.fromEntries(inputs.map(([k,c,r])=>[k,effectiveRepeats(k,c,r)]));
  }
  if(draw)zip.file('drawparams-upload.txt',await draw.arrayBuffer());
  zip.file('computational-settings.json',JSON.stringify(settings,null,2));
  if(custom){
    for(const [k,runs] of groups)for(const run of runs){
      const ids=new Set(run.table.trim().split('\n').map(row=>row.split(/\s+/)[3]));
      try{orderedLabels(ids,custom,k)}catch(e){throw Error(run.name+' — '+e.message)}
    }
    zip.file('population-labels.txt',custom.map(([id,name])=>id+' '+name+'\n').join(''));
  }
  let previous; const audit=[]; const report=[],metadata=[];
  const summary=[];
  for(const [k,c,r] of inputs){
    const offset=summary.length;
    const label='K='+k, root=zip.folder(label),dir=root.folder('CLUMPP.files');
    self.postMessage({progress:'Aligning '+r+' runs for '+label+' ('+c+' individuals)…'});
    const matrix=await align(dir,k,c,r);
    dir.file('ClumppPairMatrix',matrix);
    if(r===1){
      summary.push([label,'None','Major','1/1',0,'0']);
      root.file('MCL.files/MCL.clusters','0\t\t0\n');
    }else{
      self.postMessage({progress:'Clustering '+label+'…'});
      summary.push(...await processMatrix(matrix,label,root.folder('MCL.files')));
    }
    previous=await processModes(root,zip,k,groups.get(k),summary.slice(offset),previous,audit,report,custom,metadata);
  }
  zip.file('summary.tsv',['Group\tCutoff\tMode\tRuns\tMean similarity\tRun indices',...summary.map(r=>r.join('\t'))].join('\n')+'\n');
  zip.file("alignment.tsv",["K\tMode\tReference\tMethod\tColumn order (1-based)",...audit].join("\n")+"\n");
  zip.file("detectedModesSummery.log",report.join("\n")+"\n");
  const figures=await drawFigures(zip,audit,summary,graphic,palette);
  self.postMessage({progress:'Creating results ZIP…'});
  const pdf=zip.file('figures.pdf')?new Blob([await zip.file('figures.pdf').async('uint8array')],{type:'application/pdf'}):null;
  figures.forEach((figure,i)=>Object.assign(figure,metadata[i]));
  return {summary,figures,pdf,warning,blob:await zip.generateAsync({type:'blob',compression:'DEFLATE'})};
}
