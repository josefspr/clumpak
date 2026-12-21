'use strict';

// Preserve the archive traversal order used by SortStructureFilesDict.
async function* unpack(name, bytes) {
  if (!/\.zip$/i.test(name)) {
    yield {name: name.replace(/\s+/g, '_'), bytes};
    return;
  }
  const parent = name.includes('/') ? name.slice(0,name.lastIndexOf('/')+1) : '';
  const archive = await JSZip.loadAsync(bytes);
  for (const entry of Object.values(archive.files)) {
    const path = entry.name.replaceAll('\\','/').split('/').filter(p=>p && p!=='.' && p!=='..');
    if (entry.dir || path.some(p=>/^(__MACOSX$|\.DS_Store$|\._)/.test(p))) continue;
    const child = parent + path.join('/');
    const data = await entry.async('uint8array');
    if (/\.zip$/i.test(child)) {
      yield* unpack(child.replace(/\.zip$/i,'')+'/archive.zip', data);
    } else yield* unpack(child,data);
  }
}

function readStructure(bytes) {
  const lines = new TextDecoder().decode(bytes).split(/\r\n?|\n/).map(s=>s.trim()).filter(Boolean);
  const afterColon = line => line.slice(line.lastIndexOf(':')+1).trim().split(/\s+/);
  let rows = lines, k;
  if (lines.some(s=>s.includes('Run parameters'))) {
    const number = regex => Number(lines.find(s=>regex.test(s)).match(regex)[1]);
    const count = number(/(\d+)\s+individuals/i);
    k = number(/(\d+)\s+populations assumed/i);
    const header = lines.findIndex(s=>s.includes('Inferred ancestry of individuals'));
    const start = lines.findIndex((s,i)=>i>header && s.includes(':') && Number.isFinite(Number(afterColon(s)[0])));
    rows = lines.slice(start,start+count);
  } else {
    if(!lines.length)throw Error('Empty STRUCTURE input.');
    if(!lines[0].includes(':'))throw Error('Expected STRUCTURE output. For simple Q matrices, select ADMIXTURE before choosing the file.');
    k = afterColon(lines[0]).length;
  }

  // StructureOutputFilesAccessor::GetIndividualsTable
  const table = rows.map(line=>{
    const info = line.slice(0,line.lastIndexOf(':')).trim().split(/\s+/);
    // LABEL=0 leaves (%Miss) directly after the row number.
    // Insert the numeric label before (%Miss), preserving any population ID.
    if (info.length===2 || (info.length===3 && /^\([^()]+\)$/.test(info[1]) && !info[2].startsWith('('))) {
      info.splice(1,0,info[0]);
    } else {
      info[1] = info[0];
    }
    if (info.length===3) info.push('1');
    return info.join(' ')+' : '+afterColon(line).slice(0,k).join(' ')+'\n';
  }).join('');
  return {k, count:rows.length, table};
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
function parameters() {
  return template
    .replace(/^M[ \t]+\d+/m,'M '+settings.method)
    .replace(/^[ \t]*GREEDY_OPTION.*$/m, 'GREEDY_OPTION 2\t\t\t\t\t# 1 = All possible input orders,')
    .replace(/^[ \t]*REPEATS.*$/m, 'REPEATS '+(settings.repeats??2000)+'\t\t\t\t\t# If GREEDY_OPTION = 2, then REPEATS');
}

async function prepare(file, keepZip=false,format='structure',popFile) {
  const q=format==='admixture';
  let pops,count,names;
  if(q && popFile){
    pops=(await popFile.text()).split(/\r\n?|\n/).map(l=>l.trim()).filter(Boolean);
    if(!pops.length)throw Error('Empty populations file.');
    const numeric=pops.every(x=>/^-?\d+$/.test(x));
    if(numeric){
      if(pops.some(x=>Number(x)<-2147483648||Number(x)>2147483647))
        throw Error('Population IDs must fit a signed 32-bit integer.');
      pops=pops.map(x=>String(Number(x)));
    }
    const codes=new Map();
    pops=pops.map(name=>{
      if(!codes.has(name)) codes.set(name,numeric?name:String(codes.size+1));
      return codes.get(name);
    });
    names=[...codes].map(([name,id])=>id+' '+name).join('\n')+'\n';
  }
  const zip = new JSZip(), groups = new Map(), summary = [];
  for await (const {name,bytes} of unpack(file.name,await file.arrayBuffer())) {
    if(q && /\.(?:p|log|fam|bim|bed)$/i.test(name))continue;
    const run = q?readQ(bytes,name,pops):readStructure(bytes);
    if(q && count!==undefined && count!==run.count)throw Error(name+' has '+run.count+' individuals. Expected '+count+'.');
    count=run.count;
    let path = 'input.files/'+name;
    for(let n=2;zip.file(path);n++) path='input.files/'+n+'_'+name;
    zip.file(path,bytes);
    run.path = path; run.name = path.split('/').pop();
    if (!groups.has(run.k)) groups.set(run.k,[]);
    groups.get(run.k).push(run);
  }
  if(!groups.size)throw Error('No runs found.');
  if(names){
    zip.file('population-labels.txt',names);
    zip.file('population-ids.txt',pops.join('\n')+'\n');
  }
  for (const [k,runs] of [...groups].sort(([a],[b])=>a-b)) {
    const c = runs[0].count, r = runs.length;
    const dir = zip.folder('K='+k+'/CLUMPP.files');
    dir.file('ClumppIndFile',runs.map(x=>x.table).join(''));
    dir.file('FilesToIndex',runs.map((x,i)=>i+'\t'+x.name+'\n').join(''));
    if (k!==1) {
      dir.file('clumpp.paramfile',parameters());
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
  const k=lines[0].split(/\s+/).length;
  if(pops && pops.length!==lines.length)throw Error(name+' has '+lines.length+' individuals but the populations file has '+pops.length+' entries.');
  const table=lines.map((line,i)=>{
    const q=line.split(/\s+/);
    const where=name+', row '+(i+1);
    if(q.length!==k)throw Error(where+' needs '+k+' columns.');
    if(q.some(x=>!/^[-+]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(x)||!(+x>=0&&+x<=1)))
      throw Error(where+' needs numeric proportions from 0 to 1. Remove headers and IDs.');
    if(Math.abs(q.reduce((s,x)=>s+Number(x),0)-1)>0.010001)throw Error(where+' must sum to about 1.');
    return [i+1,i+1,'(0)',pops?pops[i]:1,':',...q.map(Number)].join(' ')+'\n';
  }).join('');
  return {k,count:lines.length,table};
}
