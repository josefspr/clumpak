'use strict';
(()=>{
  const el=id=>document.getElementById(id);
  const file=el('matrix'), button=el('cluster'), status=el('status'), link=el('download');
  let worker;
  let combined=true;
  const action=()=>combined?'Run CLUMPP + MCL':'Run MCL';
  function selectTab(id){
    const prep=id==='first';
    el('prep').hidden=!prep;
    el('mcl').hidden=prep;
    for(const name of ['full','first','second'])el(name).setAttribute('aria-pressed',name===id);
    if(prep)return;
    if(combined!==(id==='full')){
      file.value='';
      reset();
    }
    combined=id==='full';
    el('intro').hidden=el('defaults').hidden=!combined;
    el('existing').hidden=el('extra').hidden=combined;
    document.querySelector('label[for=matrix] b').textContent=combined?'STRUCTURE file or ZIP archive':'Server ZIP or pairwise similarity matrix';
    button.textContent=action();
    link.download=combined?'clumpak-results.zip':'clumpak-mcl.zip';
    link.textContent=combined?'Download results ZIP ↓':'Download MCL results ↓';
  }
  for(const tab of document.querySelectorAll('nav button'))tab.onclick=()=>selectTab(tab.id);
  selectTab('full');
  function busy(value){
    file.disabled=value;
    for(const tab of document.querySelectorAll('nav button'))tab.disabled=value;
  }
  function reset(){
    if(link.href) URL.revokeObjectURL(link.href);
    link.removeAttribute('href');
    el('modes').hidden=true;
    el('rows').replaceChildren();
    status.textContent='';
    button.disabled=!file.files.length;
  }
  function finish(message){
    worker?.terminate();
    worker=null;
    busy(false);
    button.textContent=action();
    status.textContent=message;
  }
  file.onchange=reset;
  button.onclick=()=>{
    if(worker){finish('Cancelled.');return}
    reset();
    busy(true);
    button.textContent='Cancel';
    status.textContent='Loading modules…';
    try{
      worker=new Worker('mcl-worker.js');
      worker.onerror=e=>finish(e.message||'Could not load MCL. Serve the site over HTTP or HTTPS.');
      worker.onmessage=({data})=>{
        if(data.progress){status.textContent=data.progress;return}
        if(data.error){finish(data.error);return}
        for(const values of data.summary){
          const row=el('rows').insertRow();
          for(const value of values) row.insertCell().textContent=value;
        }
        link.href=URL.createObjectURL(data.blob);
        el('modes').hidden=false;
        finish('Clustering complete. Run indices start at zero.');
      };
      worker.postMessage(combined?{structure:file.files[0]}:file.files[0]);
    }catch(e){finish('Open the site through GitHub Pages or a local HTTP server. '+e.message)}
  };
})();
