'use strict';
(()=>{
  const el=id=>document.getElementById(id);
  const file=el('matrix'), button=el('cluster'), status=el('status'), link=el('download');
  const labelFile=el('labelFile');
  let worker;
  let combined=true;
  const action=()=>combined?'Run pipeline':'Run MCL';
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
    const q=el('matrixFormat').value==='admixture';
    el('matrixOptions').hidden=!combined;
    el('matrixPopBox').hidden=!combined||!q;
    el('labelOption').hidden=!combined||q;
    el('intro').hidden=el('defaults').hidden=!combined;
    el('existing').hidden=el('extra').hidden=combined;
    document.querySelector('label[for=matrix] b').textContent=combined?(q?'Q matrix or ZIP archive':'STRUCTURE file or ZIP archive'):'Server ZIP or pairwise similarity matrix';
    button.textContent=action();
    link.download=combined?'clumpak-results.zip':'clumpak-mcl.zip';
    link.textContent=combined?'Download results ZIP ↓':'Download MCL results ↓';
  }
  for(const tab of document.querySelectorAll('nav button'))tab.onclick=()=>selectTab(tab.id);
  selectTab('full');
  function busy(value){
    lockFormat('matrix',value);
    file.disabled=labelFile.disabled=el('clearLabels').disabled=value;
    for(const tab of document.querySelectorAll('nav button'))tab.disabled=value;
  }
  const urls=[];
  function objectURL(blob){
    const url=URL.createObjectURL(blob);
    urls.push(url);
    return url;
  }
  function previews(data){
    for(const {title,svg,error} of data.figures||[]){
      const fig=document.createElement('figure'),cap=document.createElement('figcaption');
      cap.textContent=title;
      fig.append(cap);
      if(error){
        const note=document.createElement('p');
        note.textContent='Plot unavailable. '+error;
        fig.append(note);
      }else{
        const img=new Image(),download=document.createElement('a');
        img.alt=title;
        img.src=objectURL(new Blob([svg],{type:'image/svg+xml'}));
        download.href=img.src;
        download.download=title.split('|')[0].trim().replaceAll(' ','-')+'.svg';
        download.textContent='Download SVG ↓';
        fig.append(img,download);
      }
      el('plots').append(fig);
    }
    if(data.pdf){
      el('pdfLink').href=objectURL(data.pdf);
      el('pdfLink').hidden=false;
    }
  }
  function reset(){
    for(const url of urls.splice(0))URL.revokeObjectURL(url);
    el('plots').replaceChildren();
    el('pdfLink').hidden=true;
    el('pdfLink').removeAttribute('href');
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
  bindFormat('matrix',reset);
  labelFile.onchange=()=>{reset();el('clearLabels').hidden=!labelFile.files.length};
  el('clearLabels').onclick=()=>{labelFile.value='';labelFile.onchange()};
  button.onclick=()=>{
    if(worker){finish('Cancelled.');return}
    reset();
    busy(true);
    button.textContent='Cancel';
    status.textContent='Loading modules…';
    try{
      worker=new Worker('test82-mcl-worker.js');
      worker.onerror=e=>finish(e.message||'Could not load MCL. Serve the site over HTTP or HTTPS.');
      worker.onmessage=({data})=>{
        if(data.progress){status.textContent=data.progress;return}
        if(data.error){finish(data.error);return}
        for(const values of data.summary){
          const row=el('rows').insertRow();
          for(const value of values) row.insertCell().textContent=value;
        }
        previews(data);
        link.href=URL.createObjectURL(data.blob);
        el('modes').hidden=false;
        finish(data.figures?.some(f=>f.error)?'Analysis complete. Some figures could not be drawn. See details below.':'Analysis complete. Run indices start at zero.');
      };
      worker.postMessage(combined?{structure:file.files[0],format:el('matrixFormat').value,popFile:el('matrixPop').files[0],labels:labelFile.files[0]}:file.files[0]);
    }catch(e){finish('Open the site through GitHub Pages or a local HTTP server. '+e.message)}
  };
})();
