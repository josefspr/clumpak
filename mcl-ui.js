'use strict';
(()=>{
  const el=id=>document.getElementById(id);
  const file=el('matrix'), button=el('cluster'), status=el('status'), link=el('download');
  let worker;
  function selectTab(isMcl){
    el('prep').hidden=isMcl;
    el('mcl').hidden=!isMcl;
    el('first').setAttribute('aria-pressed',!isMcl);
    el('second').setAttribute('aria-pressed',isMcl);
  }
  el('first').onclick=()=>selectTab(false);
  el('second').onclick=()=>selectTab(true);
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
    file.disabled=false;
    button.textContent='Run MCL';
    status.textContent=message;
  }
  file.onchange=reset;
  button.onclick=()=>{
    if(worker){finish('Cancelled.');return}
    reset();
    file.disabled=true;
    button.textContent='Cancel';
    status.textContent='Loading MCL…';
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
      worker.postMessage(file.files[0]);
    }catch(e){finish('Open the site through GitHub Pages or a local HTTP server. '+e.message)}
  };
})();
