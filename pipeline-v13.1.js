'use strict';
const MAX_UPLOAD=102400000,MAX_INDIVIDUALS=5000,MAX_D=1e13;
function uploadName(file){
  const name=file.name.split(/[\\/]/).pop().replaceAll(' ','_').replace(/[^a-zA-Z0-9_.-]/g,'');
  if(!name||name==='.'||name==='..')throw Error('Invalid filename. Rename '+file.name+' using letters, digits, underscores, dots or hyphens.');
  return name;
}
function validateUploads(file,...others){
  if(!file)throw Error('Choose a ZIP containing the runs.');
  let size=0;
  for(const item of [file,...others].filter(Boolean)){
    uploadName(item);
    if(!item.size)throw Error(item.name+' is empty.');
    size+=item.size;
  }
  if(size>MAX_UPLOAD)throw Error('Combined uploads exceed the server limit of 102,400,000 bytes. Choose a smaller dataset.');
  if(!/\.zip$/i.test(uploadName(file)))throw Error('Upload a ZIP archive, even for a single run.');
}
function checkText(bytes,name){
  const view=bytes instanceof Uint8Array?bytes:new Uint8Array(bytes);
  if(view.some(b=>b===0||b<8||b>13&&b<32))throw Error(name+' contains binary data. Provide plain text or ZIP files.');
}
async function checkedText(file){
  const bytes=await file.arrayBuffer();
  checkText(bytes,file.name);
  return new TextDecoder().decode(bytes);
}
async function* unpack(name,bytes){
  if(!/\.zip$/i.test(name)){
    checkText(bytes,name);
    yield {name:name.replace(/\s+/g,'_'),bytes};
    return;
  }
  let archive;
  try{archive=await JSZip.loadAsync(bytes,{checkCRC32:true})}
  catch(e){throw Error('Cannot extract '+name+'. Check for a corrupt, encrypted or invalid ZIP. '+e.message)}
  const parent=name.includes('/')?name.slice(0,name.lastIndexOf('/')+1):'';
  for(const entry of Object.values(archive.files)){
    const path=entry.name.replaceAll('\\','/').split('/').filter(p=>p&&p!=='.'&&p!=='..');
    if(entry.dir||!path.length||path.some(p=>/^(__MACOSX$|\.DS_Store$|\._)/.test(p)))continue;
    const child=parent+path.join('/');
    let data;
    try{data=await entry.async('uint8array')}catch(e){throw Error('Cannot extract '+child+'. '+e.message)}
    yield* unpack(child.replace(/\.zip$/i,'/archive.zip'),data);
  }
}
function readStructure(bytes){
  const lines=new TextDecoder().decode(bytes).split(/\r\n?|\n/).map(s=>s.trim()).filter(Boolean);
  if(!lines.length)throw Error('Empty STRUCTURE input.');
  const values=s=>s.slice(s.lastIndexOf(':')+1).trim().split(/\s+/).filter(Boolean);
  const full=lines.some(s=>/Run parameters/i.test(s));
  let count=lines.length,k,start=0;
  if(full){
    function parameter(re,label){
      const n=Number(lines.find(s=>re.test(s))?.match(re)[1]);
      if(!Number.isSafeInteger(n)||n<1)throw Error('Missing or invalid '+label+' in run parameters.');
      return n;
    }
    count=parameter(/(\d+)\s+individuals\b/i,'individual count');
    k=parameter(/(\d+)\s+populations assumed/i,'K (populations assumed)');
    const header=lines.findIndex(s=>/Inferred ancestry of individuals/i.test(s));
    if(header<0)throw Error('Missing inferred ancestry of individuals table.');
    start=lines.findIndex((s,i)=>i>header&&/^\d+\s/.test(s)&&s.includes(':'));
    if(start<0)throw Error('No individual rows found below the ancestry header.');
    if(/^\d+\s.*\([^)]*\).*:/.test(lines[start+count]||''))throw Error('More individual rows than the declared '+count+'.');
  }else{
    if(!lines[0].includes(':'))throw Error('Expected a STRUCTURE report or individual table. For simple Q matrices select ADMIXTURE.');
    k=values(lines[0]).length;
    if(!k)throw Error('Missing ancestry columns in row 1.');
  }
  if(count>MAX_INDIVIDUALS)throw Error(count+' individuals exceed the 5,000 individual limit.');
  const rows=[];
  for(let i=0;i<count;i++){
    const s=lines[start+i],where='Individual row '+(i+1)+' of '+count;
    if(!s||!s.includes(':'))throw Error(where+' is missing or lacks the colon before the ancestry values.');
    const info=s.slice(0,s.lastIndexOf(':')).trim().split(/\s+/);
    if(info.length===2||(info.length===3&&/^\([^()]+\)$/.test(info[1])&&!info[2].startsWith('(')))info.splice(1,0,info[0]);
    else info[1]=info[0];
    if(info.length===3)info.push('1');
    if(info.length!==4||!/^\d+$/.test(info[0])||!/^\(\d+(?:\.\d+)?\)$/.test(info[2])||! /^-?\d+$/.test(info[3])||+info[3]<-2147483648||+info[3]>2147483647)
      throw Error(where+' has invalid STRUCTURE metadata. Expected row number, optional label, (% missing) and optional integer population ID.');
    const q=values(s);
    if(q.length<k||(!full&&q.length!==k))throw Error(where+' has '+q.length+' ancestry values. Expected K='+k+'.');
    for(let j=0;j<k;j++)if(!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(q[j])||!(+q[j]>=0&&+q[j]<=1))
      throw Error(where+', column '+(j+1)+' needs a numeric ancestry value from 0 to 1.');
    rows.push(info.join(' ')+' : '+q.slice(0,k).join(' ')+'\n');
  }
  return {k,count,table:rows.join('')};
}
// Match the server D calculation, stopping factorial growth once over budget.
function effectiveRepeats(k,c,r){
  const {method,repeats}=settings;
  if(k===1||r===1||(method===3&&repeats<=2000))return repeats;
  let factor=1;
  if(method!==3)for(let j=2;j<=k&&factor<=MAX_D;j++)factor*=j;
  const base=r*(r-1)*c*c*k/2;
  const d=base*(method===1?factor**(r-1):repeats*(method===2?factor:k));
  if(d<=MAX_D)return repeats;
  if(method===3)return 2000;
  throw Error('Estimated running time is too long for '+(method===1?'Full Search':'Greedy')+' at K='+k+' ('+r+' runs, '+c+' individuals). Choose LargeKGreedy or reduce the number of runs or K values.');
}
// Embed the unmodified server template for offline use.
const template = "# This is the file that sets the parameters for the program CLUMPP, version 1.1\n\n# Everything after \"#\" will be ignored by the program. Parameters are:\n# K, C, R, M, W, GREEDY_OPTION, REPEATS, PERMUTATIONFILE, PRINT_PERMUTED_DATA,\n# PERMUTED_DATAFILE, PRINT_EVERY_PERM and EVERY_PERMFILE. \n# All parameter names shall be followed by at least one blank space and then\n# the parameter-value.\n\n\n\n# --------------- Main parameters ---------------------------------------------\n\nDATATYPE 0\t\t\t\t\t\t# The type of data to be read in.\n\t\t\t\t\t\t\t# 0 = individual data in the file\n\t\t\t\t\t\t\t# specified by INDFILE, 1 = population\n\t\t\t\t\t\t\t# data in the file specified by\n\t\t\t\t\t\t\t# POPFILE.\n\nINDFILE arabid.indfile   \t\t\t# The name of the individual datafile.\n\t\t\t\t\t\t\t# Required if DATATYPE = 0.\n\nPOPFILE arabid.popfile\t\t\t\t# The name of the population datafile.\n\t\t\t\t\t\t\t# Required if DATATYPE = 1.\n\nOUTFILE arabid.outfile     \t\t\t# The average cluster membership \n\t\t\t\t\t\t\t# coefficients across the permuted runs\n\t\t\t\t\t\t\t# are printed here.\n\nMISCFILE arabid.miscfile\t\t\t# The parameters used and a summary of\n\t\t\t\t\t\t\t# the results are printed here. \n\nK 1      \t\t\t\t\t\t# Number of clusters.\n\nC 1\t\t\t\t      \t\t# Number of individuals or populations.\n\nR 1\t\t\t            \t\t# Number of runs.\n\nM 3\t\t\t\t\t\t\t# Method to be used (1 = FullSearch,\n\t\t\t\t\t\t\t# 2 = Greedy, 3 = LargeKGreedy).\n\nW 0\t\t\t\t\t\t\t# Weight by the number of individuals\n\t\t\t\t\t\t\t# in each population as specified in \n\t\t\t\t\t\t\t# the datafile (1 if yes, 0 if no).\n\nS 2                           \t\t# Pairwise matrix similarity statistic \n                              \t\t# to be used. 1 = G, 2 = G'. \n\n\n# - Additional options for the Greedy and LargeKGreedy algorithm (M = 2 or 3) -\n\nGREEDY_OPTION 2\t\t\t\t\t# 1 = All possible input orders,\n\t\t\t\t\t\t\t# 2 = random input orders,\n\t\t\t\t\t\t\t# 3 = pre-specified input orders.\n\nREPEATS 500\t\t\t\t\t# If GREEDY_OPTION = 2, then REPEATS\n\t\t\t\t\t\t\t# determines the number of random input\n\t\t\t\t\t\t\t# orders to be tested. If GREEDY_OPTION\n\t\t\t\t\t\t\t# = 3, then REPEATS is the number of \n\t\t\t\t\t\t\t# input orders in PERMUTATIONFILE.  \n\nPERMUTATIONFILE arabid.permutationfile \t# The permutations of the runs in \n\t\t\t\t\t\t\t# PERMUTATIONFILE will be used, if \n\t\t\t\t\t\t\t# GREEDY_OPTION = 3.\n\n\n# --------------- Optional outputs --------------------------------------------\n\nPRINT_PERMUTED_DATA 1\t\t\t\t# Print the permuted data (clusters) in\n\t\t\t\t\t\t\t# INDFILE or POPFILE to \n\t\t\t\t\t\t\t# PERMUTED_DATAFILE (0 = don't print,\n\t\t\t\t\t\t\t# 1 = print into one file, 2 = print \n\t\t\t\t\t\t\t# into separate files for each run).\n\nPERMUTED_DATAFILE arabid.perm_datafile\t# The permuted data (clusters) will be \n\t\t\t\t\t\t\t# printed to this file (if \n\t\t\t\t\t\t\t# PRINT_PERMUTED_DATA = 2, several \n\t\t\t\t\t\t\t# files with the extensions \"_1\" to \n\t\t\t\t\t\t\t# \"_R\" will be created).\n\nPRINT_EVERY_PERM 0\t\t\t\t# Print every tested permutation of the\n\t\t\t\t\t\t\t# runs and the corresponding value of \n\t\t\t\t\t\t\t# SSC to a file specified by \n\t\t\t\t\t\t\t# EVERY_PERMFILE (0 = don't print, \n\t\t\t\t\t\t\t# 1 = print). \n\t\t\t\t\t\t\t# Note that printing may result in a \n\t\t\t\t\t\t\t# very large file.\n\nEVERY_PERMFILE arabid.every_permfile\t# Every tested permutation of the runs\n\t\t\t\t\t\t\t# and the corresponding SSC will be\n\t\t\t\t\t\t\t# printed here. \n\nPRINT_RANDOM_INPUTORDER 0\t\t\t# Print random input orders of runs to\n                                    \t# RANDOM_INPUTORDER (0 = don't print,\n                                       \t# 1 = print). This option is only \n                                        \t# available if GREEDY_OPTION = 2.\n\nRANDOM_INPUTORDERFILE arabid.random_inputorderfile # Every random input order \n                                        \t# of the runs (generated by CLUMPP if \n                                        \t# GREEDY_OPTION = 2) will be printed\n                                        \t# here. \n\n\n# --------------- Advanced options --------------------------------------------\n\nOVERRIDE_WARNINGS 0\t\t\t\t# This option allows the user to \n\t\t\t\t\t\t\t# override non-crucial warnings from \n\t\t\t\t\t\t\t# the program (0 allow warnings, 1 do \n\t\t\t\t\t\t\t# not issue non-crucial warnings).\n\nORDER_BY_RUN 1\t\t\t\t\t# Permute the clusters of the output \n\t\t\t\t\t\t\t# files by the specified run. (0 to \n\t\t\t\t\t\t\t# not specify a run, 1 to R specifies\n\t\t\t\t\t\t\t# a run in the INDFILE or POPFILE).   \n\n\n# --------------- Additional comments -----------------------------------------\n\n# The term ''permutation'' is used in two different contexts, permutations of \n# membership coefficients, or clusters, and permutations of runs.\n\n# For example, if the datafile has has data A B C D E (each letter indicates a \n# column corresponding to a cluster), then permutation 3 2 5 1 4 of the\n# clusters means C B E A D.\n\n# Permutation 4 1 2 3 of runs 1-4 would mean start with run 4, then run 1, then\n# run 2, and then run 3.\n\n\n# --------------- Command line arguments --------------------------------------\n\n# -i INDFILE\n# -p POPFILE\n# -o OUTFILE\n# -j MISCFILE\n# -k K\n# -c C\n# -r R\n# -m M\n# -w W\n# -s S\n# -----------------------------------------------------------------------------\n\n";

// Mirror CreateParamFileForCLUMPPRun. Dimensions and paths are CLI overrides.
// Each analysis runs in a dedicated worker.
const defaults={method:3,repeats:2000,threshold:null,fraction:0.10};
let settings=defaults;
function configure(options){
  const cfg={...defaults,...options};
  const {method,repeats,threshold,fraction}=cfg;
  if(![1,2,3].includes(method))throw Error('Choose a CLUMPP search method.');
  if(method===1)cfg.repeats=null;
  else if(!Number.isInteger(repeats)||repeats<500||repeats>10000||repeats%100)throw Error('Use 500–10000 repeats in steps of 100.');
  function valid(n,step){
    return Number.isFinite(n)&&n>=0&&n<1&&Math.abs(n/step-Math.round(n/step))<1e-8;
  }
  if(threshold!==null&&!valid(threshold,0.01))throw Error('Use a similarity threshold from 0 to 0.99 in steps of 0.01.');
  if(!valid(fraction,0.05))throw Error('Use a minimum fraction from 0 to 0.95 in steps of 0.05.');
  settings=cfg;
}
function parameters(repeats=settings.repeats) {
  return template
    .replace(/^M[ \t]+\d+/m,'M '+settings.method)
    .replace(/^[ \t]*GREEDY_OPTION.*$/m, 'GREEDY_OPTION 2\t\t\t\t\t# 1 = All possible input orders,')
    .replace(/^[ \t]*REPEATS.*$/m, 'REPEATS '+(repeats??1)+'\t\t\t\t\t# If GREEDY_OPTION = 2, then REPEATS');
}

async function prepare(file, keepZip=false,format='structure',popFile) {
  const q=format==='admixture';
  let pops,count,names;
  if(q && popFile){
    // Population names are strings, including numeric codes and leading zeroes.
    const text=(await checkedText(popFile)).replace(/\r\n?/g,'\n');
    if(!text.trim())throw Error('Empty populations file.');
    pops=text.replace(/\n$/,'').split('\n').map((line,i)=>{
      const name=line.trim();
      if(!name)throw Error('Blank population at line '+(i+1)+'. Supply one population per individual.');
      return name;
    });
    const codes=new Map();
    pops=pops.map(name=>{
      if(!codes.has(name)) codes.set(name,String(codes.size+1));
      return codes.get(name);
    });
    names=[...codes].map(([name,id])=>id+' '+name).join('\n')+'\n';
  }
  const zip = new JSZip(), groups = new Map(), summary = [];
  for await (const {name,bytes} of unpack(uploadName(file),await file.arrayBuffer())) {
    if(q && /\.(?:p|log|fam|bim|bed)$/i.test(name))continue;
    let run;
    try{run=q?readQ(bytes,name,pops):readStructure(bytes)}
    catch(e){throw Error(q?e.message:name+' — '+e.message)}
    if(run.count>MAX_INDIVIDUALS)throw Error(name+' exceeds the 5,000 individual limit.');
    if(count!==undefined && count!==run.count)throw Error(name+' has '+run.count+' individuals. Expected '+count+'.');
    count=run.count;
    let path = 'input.files/'+name;
    for(let n=2;zip.file(path);n++) path='input.files/'+n+'_'+name;
    zip.file(path,bytes);
    if(q){
      if(!pops){
        pops=Array(count).fill('1');
        names='1 1\n';
        zip.file('AdmixtureIndToPopFictiveFile',pops.join('\n')+'\n');
      }
      const base=path.split('/').pop();
      path='converted.input.files/'+base+'.converted';
      for(let n=2;zip.file(path);n++)path='converted.input.files/'+n+'_'+base+'.converted';
      zip.file(path,run.converted);
      delete run.converted;
    }
    run.path = path; run.name = path.split('/').pop();
    if (!groups.has(run.k)) groups.set(run.k,[]);
    groups.get(run.k).push(run);
  }
  if(!groups.size)throw Error('No runs found.');
  if(names){
    zip.file('AdmixturePopIdToPopName',names);
    zip.file('population-labels.txt',names);
    zip.file('population-ids.txt',pops.join('\n')+'\n');
  }
  for (const [k,runs] of [...groups].sort(([a],[b])=>a-b)) {
    const c = runs[0].count, r = runs.length;
    const repeats=effectiveRepeats(k,c,r);
    const dir = zip.folder('K='+k+'/CLUMPP.files');
    dir.file('ClumppIndFile',runs.map(x=>x.table).join(''));
    dir.file('FilesToIndex',runs.map((x,i)=>i+'\t'+x.name+'\n').join(''));
    if (k!==1) {
      dir.file('clumpp.paramfile',parameters(repeats));
      dir.file('ClumppCommands.sh',`#!/bin/sh
set -eu
cd "$(dirname "$0")"
CLUMPP clumpp.paramfile -i ClumppIndFile -o ClumppIndFile.output -j ClumppIndFile.misc -c ${c} -m ${settings.method} -k ${k} -r ${r}
`);
    }
    summary.push([k,c,r,k===1?'Bypassed':'Prepared']);
  }
  if(keepZip) return {zip,summary,groups,names};
  return {summary,blob:await zip.generateAsync({type:'blob',compression:'DEFLATE'})};
}

function readQ(bytes,name,pops){
  const lines=new TextDecoder().decode(bytes).split(/\r\n?|\n/).map(l=>l.trim()).filter(Boolean);
  if(!lines.length)throw Error(name+' is empty.');
  if(lines.length>MAX_INDIVIDUALS)throw Error(name+" exceeds the 5,000 individual limit.");
  if(!/^[\d.\s]+$/.test(lines[0]))throw Error(name+', row 1 needs numeric proportions in decimal format. Remove headers, IDs, signs and scientific notation.');
  const k=lines[0].split(/\s+/).length;
  if(pops && pops.length!==lines.length)throw Error(name+' has '+lines.length+' individuals but the populations file has '+pops.length+' entries.');
  const table=lines.map((line,i)=>{
    const q=line.split(/\s+/);
    const where=name+', row '+(i+1);
    if(q.length!==k)throw Error(where+' needs '+k+' columns.');
    if(q.some(x=>!/^[-+]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(x)||!(+x>=0&&+x<=1)))
      throw Error(where+' needs numeric proportions from 0 to 1. Remove headers and IDs.');
    if(Math.abs(q.reduce((s,x)=>s+Number(x),0)-1)>0.010001)throw Error(where+' must sum to about 1.');
    return [i+1,i+1,'(0)',pops?pops[i]:1,':',...q].join(' ')+'\n';
  }).join('');
  const converted=lines.map((line,i)=>[i+1,i+1,'(0)',pops?pops[i]:1,':',line].join(' ')+'\n').join('');
  return {k,count:lines.length,table,converted};
}
