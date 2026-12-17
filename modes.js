'use strict';
// Each mode uses its first source run for the population table.
function populationTable(text,run){
  const lines=text.split('\n');
  const header=lines.findIndex(line=>line.includes('population in each of the'));
  if(header>=0 && text.includes('Run parameters')){
    const end=lines.findIndex((line,i)=>i>header+4 && line.includes('----------'));
    if(end>header+5)return lines.slice(header+5,end).join('\n')+'\n';
  }
  const sizes=new Map();
  for(const row of run.table.trim().split('\n')){
    const id=row.split(/\s+/)[3];
    sizes.set(id,(sizes.get(id)||0)+1);
  }
  return [...sizes].map(([id,n])=>id+':\t'+'0.0 '.repeat(run.k)+'\t'+n+'\n').join('');
}

function columnOrder(rows,k,labels,ref){
  const indices=Array.from({length:k},(_,i)=>i);
  if(!ref){
    const ids=new Set(rows.map(row=>row.pop));
    const first=labels.find(id=>ids.has(id));
    if(first===undefined)throw Error('No population ID matches the CLUMPP rows.');
    const sums=indices.map(()=>0);
    for(const row of rows)if(row.pop===first)for(const j of indices)sums[j]+=Number(row.q[j]);
    return indices.sort((a,b)=>sums[b]-sums[a]);
  }
  if(ref.values.length!==rows.length)throw Error('Different individual counts across K.');
  // The squared Frobenius distance separates into column costs.
  const costs=indices.map(i=>indices.map(j=>{
    let value=0;
    for(let n=0;n<rows.length;n++){
      const a=ref.values[n][i]??0,b=Number(rows[n].q[j]);
      value+=a*a+b*b-2*a*b;
    }
    return value;
  }));
  if(k>8){
    const pairs=indices.flatMap(i=>indices.map(j=>({i,j,cost:costs[i][j]})));
    pairs.sort((a,b)=>a.cost-b.cost);
    const order=[],taken=new Set();
    for(const {i,j} of pairs)if(order[i]===undefined&&!taken.has(j)){
      order[i]=j;taken.add(j);
    }
    return order;
  }
  let best=Infinity, result;
  const order=[];
  function visit(i,used,total){
    if(i===k){
      if(total<best){best=total;result=order.slice()}
      return;
    }
    for(const j of indices)if(!(used&(1<<j))){
      order[i]=j;visit(i+1,used|(1<<j),total+costs[i][j]);
    }
  }
  visit(0,0,0);
  return result;
}

async function processModes(root,zip,k,runs,modes,previous,audit,report){
  let major,minor=0;
  report.push('K='+k);
  for(const [, ,kind,fraction,mean,ids] of modes){
    if(kind==='Filtered')continue;
    const name=kind==='Major'?'MajorCluster':'MinorCluster'+(++minor);
    self.postMessage({progress:'K='+k+' · aligning '+name+' ('+fraction+' runs)…'});
    const selected=ids.split(' ').map(i=>runs[Number(i)]);
    const folder=root.folder(name),dir=folder.folder('CLUMPP.files');
    folder.file('clusterFiles',selected.map(run=>run.name+'\n').join(''));
    dir.file('FilesToIndex',selected.map((run,i)=>i+'\t'+run.name+'\n').join(''));
    dir.file('ClumppIndFile',selected.map(run=>run.table).join(''));
    const texts=await Promise.all(selected.map(run=>zip.file(run.path).async('string')));
    const pop=populationTable(texts[0],selected[0]);
    const labels=pop.trim().split(/\r?\n/).filter(s=>s.trim()).map(s=>s.split(':')[0].trim());
    dir.file('ClumppPopFile',pop);
    folder.file('labelsBelowFigure',labels.map(id=>id+' '+id+'\n').join(''));
    const ln=texts.map(s=>s.match(/Estimated Ln Prob of Data\s*=\s*([-+.\deE]+)/)?.[1]);
    const avg=ln.every(Boolean)?(ln.reduce((sum,x)=>sum+Number(x),0)/ln.length).toFixed(3):'NA';
    report.push(fraction+'\t\t\t\tLnProb mean: '+avg+'\t\t\t\tMean similarity score: '+Number(mean).toFixed(3));
    if(k!==1)dir.file('clumpp.paramfile',parameters());
    await align(dir,k,selected[0].count,selected.length);
    const path='ClumppIndFile.output';
    const rows=(await dir.file(path).async('string')).trim().split(/\r?\n/).map(line=>{
      const [prefix,values]=line.trim().split(':');
      return {prefix,pop:prefix.split(/\s+/)[3],q:values.trim().split(/\s+/)};
    });
    const ref=previous||major;
    const order=columnOrder(rows,k,labels,ref);
    const aligned=rows.map(row=>order.map(j=>row.q[j]));
    dir.file(path,rows.map((row,i)=>row.prefix+' : '+aligned[i].join(' ')+'\n').join(''));
    if(kind==='Major')major={k,values:aligned.map(row=>row.map(Number))};
    audit.push([k,name,ref?'K='+ref.k+' major':'First population',ref?(k>8?'Greedy':'Exhaustive'):'Descending mean',order.map(j=>j+1).join(' ')].join('\t'));
  }
  return major;
}
