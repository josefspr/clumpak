'use strict';
// Interpret only the horizontal individual bars and numeric labels emitted
// by DISTRUCT 1.1 with the shipped settings. Never execute PostScript.
function drawing(ps,n,style){
  const colors={},keys={},bars=[],labels=[],separators=[];
  const width=468/n;
  for(const line of ps.split('\n')){
    let m;
    if((m=line.match(/^\/c(\d+)\s*\{\s*([.\d]+)\s+([.\d]+)\s+([.\d]+)\s+sc/))){
      colors[m[1]]=m.slice(2).map(v=>Math.min(1,+v));
    }else if((m=line.match(/^\/d(\d+) \{c(\d+)\}/)))keys[m[1]]=m[2];
    else if((m=line.match(/^\/d(\d+) \{(\S+) setgray/))){
      colors['g'+m[1]]=Array(3).fill(Number(m[2]));keys[m[1]]='g'+m[1];
    }else if((m=line.match(/^d(\d+) (\d+) wm (\S+) bhm M (\d+) wm 0 V 0 (\S+) bhm V/))){
      const [,j,i,start,w,h]=m;
      if(+h>0)bars.push([i*width,start*50,w*width,h*50,colors[keys[j]]]);
    }
    else if((m=line.match(/^d(\d+) (\d+) wm (\S+) ru (\S+) ld/))){
      const [,j,i,start,h]=m;
      if(+h>0)bars.push([i*width,start*50,width,h*50,colors[keys[j]]]);
    }else if((m=line.match(/^setsep c0 (\d+) wm /)))separators.push(+m[1]*width);
    else if((m=line.match(/^c0 (\d+) (\d+) bbm \(([-+\d.]+)\) rotshow/))){
      labels.push([(+m[1]+(+m[2]-.3)/2)*width+3,m[3]]);
    }
  }
  if(!bars.length||bars.some(b=>!b[4]||!b.slice(0,4).every(Number.isFinite))||(!labels.length&&(!style||style.PRINT_LABEL_BELOW)))
    throw Error('Unexpected DISTRUCT drawing commands');
  return {bars,labels,separators,style};
}
const fmt=v=>String(+v.toFixed(6));
// Keep user text out of the native parser. Encode each output format separately.
const literal=s=>s.replace(/[()\\\x80-\xff]/g,c=>'\\'+(c.charCodeAt(0)>127?c.charCodeAt(0).toString(8):c));
const xml=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const widths=[278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611, 975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556, 333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 761, 278, 333, 556, 556, 556, 556, 280, 556, 333, 737, 370, 556, 584, 333, 737, 333, 400, 584, 333, 333, 333, 611, 556, 278, 333, 333, 365, 556, 834, 834, 834, 611, 722, 722, 722, 722, 722, 722, 1000, 722, 667, 667, 667, 667, 278, 278, 278, 278, 722, 722, 778, 778, 778, 778, 778, 584, 778, 722, 722, 722, 722, 667, 667, 611, 556, 556, 556, 556, 556, 556, 889, 556, 556, 556, 556, 556, 278, 278, 278, 278, 611, 611, 611, 611, 611, 611, 611, 584, 611, 611, 611, 611, 611, 556, 611, 556];
const textWidth=s=>[...s].reduce((w,c)=>w+widths[c.charCodeAt(0)-32],0)*.006;
function margins(labels){
  let left=0,down=0;
  for(const [x,id] of labels){
    const w=textWidth(id);
    left=Math.max(left,Math.ceil(w*.5-x-8));
    down=Math.max(down,Math.ceil(w*.8661-32));
  }
  return [left,down];
}
function svgPlot({bars,labels,separators}){
  const [left,down]=margins(labels),x=-16-left,w=500+left,h=100+down;
  const s=['<svg xmlns="http://www.w3.org/2000/svg" width="'+2*w+'" height="'+2*h+'" viewBox="'+x+' -4 '+w+' '+h+'">','<rect x="'+x+'" y="-4" width="'+w+'" height="'+h+'" fill="white"/>','<rect width="468" height="50" fill="none" stroke="black" stroke-width="3"/>','<g shape-rendering="crispEdges">'];
  for(const [x,y,w,h,rgb] of bars){
    s.push(`<rect x="${fmt(x)}" y="${fmt(50-y-h)}" width="${fmt(w)}" height="${fmt(h)}" fill="rgb(${rgb.map(v=>Math.round(v*255))})"/>`);
  }
  s.push('</g>');
  for(const x of separators)s.push(`<path d="M${fmt(x)} 0v50" stroke="black" stroke-width=".3"/>`);
  for(const [x,id] of labels)s.push(`<text transform="translate(${fmt(x)} 57) rotate(-60)" text-anchor="end" font-family="Helvetica,Arial,sans-serif" font-size="6" font-weight="bold">${xml(id)}</text>`);
  return s.join('\n')+'\n</svg>';
}
// ASCII-only vector PDF. All coordinates are in points.
function pdfPlot(pages){
  const obj=['','<< /Type /Catalog /Pages 2 0 R >>','','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>'];
  if(pages.some(p=>p.plot.labels.some(([,s])=>/[^\d.+-]/.test(s))))obj[3]=obj[3].replace(' >>',' /Encoding /WinAnsiEncoding >>');
  const refs=[];
  for(const {plot,title} of pages){
    if(plot.style){
      const {W,H,body}=customPlot(plot,title);
      const i=obj.length;
      refs.push(i+' 0 R');
      obj.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '+W+' '+H+'] /Resources << /Font << /F 3 0 R >> >> /Contents '+(i+1)+' 0 R >>',
        '<< /Length '+body.length+' >>\nstream\n'+body+'endstream');
      continue;
    }
    const [left,down]=margins(plot.labels);
    const ops=['q 1 0 0 1 '+(36+left)+' '+(46+down)+' cm','3 w 0 0 468 50 re S'];
    if(title)ops.push('BT /F 10 Tf 0 63 Td ('+title+') Tj ET');
    for(const [x,y,w,h,color] of plot.bars)ops.push(color.join(' ')+' rg '+[x,y,w,h].map(fmt).join(' ')+' re f');
    ops.push('0 g 0.3 w');
    for(const x of plot.separators)ops.push(fmt(x)+' 0 m '+fmt(x)+' 50 l S');
    for(const [x,id] of plot.labels){
      const len=textWidth(id);
      ops.push('BT /F 6 Tf .5 .8660254 -.8660254 .5 '+fmt(x-len*.5)+' '+fmt(-7-len*.8660254)+' Tm ('+literal(id)+') Tj ET');
    }
    const body=ops.join('\n')+'\nQ\n',i=obj.length;
    refs.push(i+' 0 R');
    obj.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '+(540+left)+' '+(down+(title?126:104))+'] /Resources << /Font << /F 3 0 R >> >> /Contents '+(i+1)+' 0 R >>',
      '<< /Length '+body.length+' >>\nstream\n'+body+'endstream');
  }
  obj[2]='<< /Type /Pages /Count '+refs.length+' /Kids ['+refs.join(' ')+'] >>';
  let pdf='%PDF-1.4\n',xref='xref\n0 '+obj.length+'\n0000000000 65535 f \n';
  for(let i=1;i<obj.length;i++){
    xref+=String(pdf.length).padStart(10,'0')+' 00000 n \n';
    pdf+=i+' 0 obj\n'+obj[i]+'\nendobj\n';
  }
  return pdf+xref+'trailer\n<< /Size '+obj.length+' /Root 1 0 R >>\nstartxref\n'+pdf.length+'\n%%EOF\n';
}
async function drawFigures(zip,audit,summary,graphic,colors){
  async function load(path){
    const r=await fetch(path);
    if(!r.ok)throw Error('Could not load '+path);
    return path.endsWith('.wasm')?new Uint8Array(await r.arrayBuffer()):r.text();
  }
  const [wasmBinary,template,perm]=await Promise.all(['wasm/distruct.wasm','distruct/drawparams','distruct/ClustersPermutationsAndColorsFile'].map(load));
  const modes=summary.filter(r=>r[2]!=='Filtered'),pages=[],figures=[];
  for(const [i,line] of audit.entries()){
    const [k,name]=line.split('\t'),group='K='+k,dir=zip.folder(group+'/'+name);
    const title=group+'  '+name+'  |  '+modes[i][3]+' runs  |  Mean similarity '+Number(modes[i][4]).toFixed(3);
    self.postMessage({progress:'Drawing '+group+' '+name+'…'});
    try{
      const get=path=>dir.file(path).async('string');
      const [pop,ind,labels]=await Promise.all(['CLUMPP.files/ClumppPopFile','CLUMPP.files/ClumppIndFile.output','labelsBelowFigure'].map(get));
      const n=ind.trim().split('\n').length,m=pop.trim().split('\n').length;
      if(k>40||n>5000||m>5000)throw Error('Plot exceeds the 40-color palette or 5,000 individual/population limit.');
      const drawparams=graphic?effectiveDraw(template,graphic,k,m,n):template.replace(/^#define INDIVWIDTH.*$/m,'#define INDIVWIDTH '+Number((468/n).toPrecision(15))+'\t// (d) width of an individual')
        .replace(/^#define PRINT_LABEL_ATOP.*$/m,'#define PRINT_LABEL_ATOP  0  // (B) print labels above figure');
      const style=graphic?Object.fromEntries([...drawparams.matchAll(/^#define[ \t]+(\w+)[ \t]+(\S+)/gm)].map(m=>[m[1],Number(m[2])])):null;
      dir.file('drawparams',drawparams);
      if(style && style.PRINT_INDIVS===0 && pop.trim().split('\n').some(row=>!row.split(':')[1].trim().split(/\s+/).slice(0,+k).some(Number)))
        throw Error('PRINT_INDIVS 0 needs population Q values in the STRUCTURE input. Use PRINT_INDIVS 1 for simple matrices.');
      const palette=colors || (style?.GRAYSCALE?Array.from({length:+k},(_,i)=>(i+1)+' '+((i+1)/(+k+1)).toFixed(5)).join('\n')+'\n':perm);
      if(style?.GRAYSCALE)dir.file('grayscale.perm',palette);
      const logs=[];
      const mod=await create_distruct({noInitialRun:true,wasmBinary,thisProgram:'distruct',print:s=>logs.push(s),printErr:s=>logs.push(s)});
      const names=new Map(labels.trim().split('\n').map(line=>{
        const i=line.indexOf(' ');
        return [line.slice(0,i),line.slice(i+1)];
      }));
      const numeric=[...names.keys()].map(id=>id+' '+id+'\n').join('');
      for(const [path,data] of Object.entries({pop,ind,labels:numeric,perm:palette,drawparams}))mod.FS.writeFile(path,data);
      const rc=mod.callMain(['-K',k,'-M',String(m),'-N',String(n),'-p','pop','-i','ind','-o','out.ps','-b','labels','-c','perm','-d','drawparams']);
      if(rc)throw Error(logs.slice(-6).join(' ')||'DISTRUCT failed');
      let ps=mod.FS.readFile('out.ps',{encoding:'utf8'});
      const plot=drawing(ps,n,style);
      plot.labels=plot.labels.map(([x,id])=>[x,names.get(id)??id]);
      ps=ps.replace(/^(c0 \d+ \d+ bbm \()([-+\d.]+)(\) rotshow)/gm,
        (_,start,id,end)=>start+literal(names.get(id)??id)+end);
      if([...names.values()].some(s=>/[^\d.+-]/.test(s)))
        ps=ps.replace('/Helvetica-Bold findfont fh scalefont setfont','/Helvetica-Bold findfont dup length dict begin {1 index /FID ne {def} {pop pop} ifelse} forall /Encoding ISOLatin1Encoding def currentdict end /LatinBold exch definefont fh scalefont setfont');
      dir.file('distructOutput.ps',ps);
      const svg=style?customPlot(plot,'',true):svgPlot(plot);
      dir.file('distructOutput.svg',svg);
      dir.file('distructOutput.pdf',pdfPlot([{plot}]));
      pages.push({plot,title});
      figures.push({title,svg});
    }catch(e){
      const error=String(e.message||e);
      figures.push({title,error});
      dir.file('figure-error.txt',error);
    }
  }
  if(pages.length)zip.file('figures.pdf',pdfPlot(pages));
  return figures;
}

// Accept only numeric directives. Never forward uploaded paths or code to DISTRUCT.
function readDraw(text){
  const config=Object.create(null);
  const flags='PRINT_INDIVS PRINT_LABEL_ATOP PRINT_LABEL_BELOW PRINT_SEP GRAYSCALE ECHO_DATA REPRINT_DATA PRINT_INFILE_NAME PRINT_COLOR_BREWER'.split(' ');
  const bounds={FONTHEIGHT:[.1,500],BOXHEIGHT:[.1,5000],XSCALE:[.01,100],YSCALE:[.01,100],ORIENTATION:[0,3]};
  for(const key of ['LINEWIDTH_RIM','LINEWIDTH_SEP','LINEWIDTH_IND'])bounds[key]=[0,500];
  for(const key of ['ANGLE_LABEL_ATOP','ANGLE_LABEL_BELOW'])bounds[key]=[0,180];
  for(const key of ['DIST_ABOVE','DIST_BELOW','XORIGIN','YORIGIN'])bounds[key]=[-10000,10000];
  for(const key of flags)bounds[key]=[0,1];
  for(const line of text.replace(/individual[ \t]*#define\s+ORIENTATION/g,'individual\n#define ORIENTATION').split(/\r\n?|\n/)){
    const m=line.split('//')[0].trim().match(/^#define\s+(\w+)\s*(.*)$/);
    if(!m)continue;
    const [,key,raw]=m,v=Number(raw);
    if(/^(INFILE_\w+|OUTFILE|K|NUMPOPS|NUMINDS|INDIVWIDTH)$/.test(key))continue;
    if(!Object.hasOwn(bounds,key))throw Error('Unknown drawparams setting '+key+'.');
    const [min,max]=bounds[key];
    if(!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(raw)||!Number.isFinite(v)||v<min||v>max||((flags.includes(key)||key==='ORIENTATION')&&!Number.isInteger(v)))
      throw Error('Invalid drawparams value for '+key+'. Expected '+min+' to '+max+'.');
    config[key]=v;
  }
  if(!Object.keys(config).length)throw Error('No graphical #define settings found in drawparams.');
  return config;
}
function effectiveDraw(template,custom,k,m,n){
  return template.replace(/^#define[ \t]+(\w+)[ \t]+(\S+)/gm,(line,key)=>{
    const values={...custom,K:k,NUMPOPS:m,NUMINDS:n,INDIVWIDTH:Number((468/n).toPrecision(15)),PRINT_LABEL_ATOP:0};
    return Object.hasOwn(values,key)?'#define '+key+' '+values[key]:line;
  });
}
// Shared bottom-up geometry for both vector formats. Crop to the rotated plot.
function layout(plot){
  const p=plot.style,h=p.BOXHEIGHT,f=p.FONTHEIGHT,t=p.ANGLE_LABEL_BELOW*Math.PI/180;
  const c=Math.cos(t),s=Math.sin(t),a=p.ORIENTATION*Math.PI/2;
  const A=Math.round(Math.cos(a))*p.XSCALE,B=Math.round(Math.sin(a))*p.YSCALE;
  const C=-Math.round(Math.sin(a))*p.XSCALE,D=Math.round(Math.cos(a))*p.YSCALE;
  let l=0,r=0,b=0,u=0;
  function include(x,y){
    const X=x*A+y*C,Y=x*B+y*D;
    l=Math.min(l,X);r=Math.max(r,X);b=Math.min(b,Y);u=Math.max(u,Y);
  }
  const pad=Math.max(p.LINEWIDTH_RIM,p.LINEWIDTH_SEP)/2;
  for(const x of [-pad,468+pad])for(const y of [-pad,h+pad])include(x,y);
  const texts=plot.labels.map(([x,id])=>[x+f/2-3,p.DIST_BELOW,c,s,id]);
  if(p.PRINT_INFILE_NAME)texts.push([0,3*h,1,0,'pop']);
  for(const [x,y,cos,sin,id] of texts){
    const len=textWidth(id)*f/6;
    for(const w of (p.PRINT_INFILE_NAME&&y===3*h?[0,len*1.12]:[-len*1.12,0]))for(const v of [-f*.35,f])include(x+w*cos-v*sin,y+w*sin+v*cos);
  }
  return {h,f,texts,A,B,C,D,l,b,w:Math.ceil(r-l)+24,height:Math.ceil(u-b)+24};
}
function customPlot(plot,title='',svg=false){
  const {h,f,texts,A,B,C,D,l,b,w,height}=layout(plot),p=plot.style;
  const W=title?Math.max(w,500):w,H=height+(title?24:0),x=(W-w)/2+12-l,y=12-b;
  const ops=[];
  if(svg) ops.push('<svg xmlns="http://www.w3.org/2000/svg" width="'+W*2+'" height="'+H*2+'" viewBox="0 0 '+W+' '+H+'"><rect width="100%" height="100%" fill="white"/><g transform="matrix('+[A,-B,C,-D,x,H-y].map(fmt).join(' ')+')">');
  else{
    if(title)ops.push('BT /F 10 Tf 12 '+(H-16)+' Td ('+literal(title)+') Tj ET');
    ops.push('q '+[A,B,C,D,x,y].map(fmt).join(' ')+' cm');
  }
  if(p.LINEWIDTH_RIM)ops.push(svg?'<rect width="468" height="'+h+'" fill="none" stroke="black" stroke-width="'+p.LINEWIDTH_RIM+'"/>':p.LINEWIDTH_RIM+' w 0 0 468 '+h+' re S');
  if(svg)ops.push('<g shape-rendering="crispEdges">');
  for(const [X,Y,width,size,color] of plot.bars){
    const box=[X,Y*h/50,width,size*h/50].map(fmt);
    ops.push(svg?'<rect x="'+box[0]+'" y="'+box[1]+'" width="'+box[2]+'" height="'+box[3]+'" fill="rgb('+color.map(v=>Math.round(v*255)).join(',')+')"/>':color.join(' ')+' rg '+box.join(' ')+' re f');
  }
  if(svg)ops.push('</g>');else ops.push('0 g');
  if(p.LINEWIDTH_SEP)for(const X of plot.separators)ops.push(svg?'<path d="M'+fmt(X)+' 0v'+h+'" stroke="black" stroke-width="'+p.LINEWIDTH_SEP+'"/>':p.LINEWIDTH_SEP+' w '+fmt(X)+' 0 m '+fmt(X)+' '+h+' l S');
  for(const [X,Y,c,s,id] of texts){
    const len=textWidth(id)*f/6,offset=id==='pop'&&Y===3*h&&p.PRINT_INFILE_NAME?0:len;
    const T=[c,s,-s,c,X-offset*c,Y-offset*s].map(fmt).join(' ');
    ops.push(svg?'<text transform="matrix('+T+') scale(1 -1)" font-family="Helvetica,Arial,sans-serif" font-weight="bold" font-size="'+f+'">'+xml(id)+'</text>':'BT /F '+f+' Tf '+T+' Tm ('+literal(id)+') Tj ET');
  }
  if(svg)return ops.join('\n')+'</g></svg>';
  return {W,H,body:ops.join('\n')+'\nQ\n'};
}

// Supported DISTRUCT names and ColorBrewer family sizes.
const standardColors=new Set('BLACK ORANGE BLUE YELLOW PINK GREEN PURPLE RED LIGHT_GREEN DARK_BLUE LIGHT_PURPLE LIGHT_YELLOW BROWN LIGHT_BLUE OLIVE_GREEN PEACH SEA_GREEN YELLOW_GREEN BLUE_PURPLE BLUE_GREEN GRAY DARK_GREEN LIGHT_GRAY RED2 LIGHT_BLUE2 LIGHT_ORANGE DARK_GRAY LIGHT_PINK DARK_BROWN DARK_ORANGE DARK_PURPLE WHITE COLOR32 COLOR33 COLOR34 COLOR35 COLOR36 COLOR37 COLOR38 COLOR39 COLOR40 COLOR41 COLOR42 COLOR43 COLOR44 COLOR45 COLOR46 COLOR47 COLOR48 COLOR49 COLOR50 COLOR51 COLOR52 COLOR53 COLOR54 COLOR55 COLOR56 COLOR57 COLOR58 COLOR59 COLOR60 COLOR61 COLOR62 COLOR63 COLOR64 COLOR65 COLOR66 COLOR67 COLOR68 COLOR69 COLOR70 COLOR71 COLOR72 COLOR73 COLOR74 COLOR75 COLOR76 COLOR77 COLOR78 COLOR79 COLOR80 COLOR101 COLOR102 COLOR103 COLOR104 COLOR105 COLOR106 COLOR107 COLOR108 COLOR109 COLOR110 COLOR111 COLOR112 COLOR113 COLOR114 COLOR115 COLOR116 COLOR117 COLOR118 COLOR119 COLOR120 COLOR121 COLOR122 COLOR123 COLOR124 COLOR125 COLOR126 COLOR127 COLOR128 COLOR129 COLOR130'.split(' '));
const brewerSizes={"ACCENT_3_QUAL": 3, "ACCENT_4_QUAL": 4, "ACCENT_5_QUAL": 5, "ACCENT_6_QUAL": 6, "ACCENT_7_QUAL": 7, "ACCENT_8_QUAL": 8, "BLUES_3_SEQ": 3, "BLUES_4_SEQ": 4, "BLUES_5_SEQ": 5, "BLUES_6_SEQ": 6, "BLUES_7_SEQ": 7, "BLUES_8_SEQ": 8, "BLUES_9_SEQ": 9, "BRBG_3_DIV": 3, "BRBG_4_DIV": 4, "BRBG_5_DIV": 5, "BRBG_6_DIV": 6, "BRBG_7_DIV": 7, "BRBG_8_DIV": 8, "BRBG_9_DIV": 9, "BRBG_10_DIV": 10, "BRBG_11_DIV": 11, "BUGN_3_SEQ": 3, "BUGN_4_SEQ": 4, "BUGN_5_SEQ": 5, "BUGN_6_SEQ": 6, "BUGN_7_SEQ": 7, "BUGN_8_SEQ": 8, "BUGN_9_SEQ": 9, "BUPU_3_SEQ": 3, "BUPU_4_SEQ": 4, "BUPU_5_SEQ": 5, "BUPU_6_SEQ": 6, "BUPU_7_SEQ": 7, "BUPU_8_SEQ": 8, "BUPU_9_SEQ": 9, "DARK2_3_QUAL": 3, "DARK2_4_QUAL": 4, "DARK2_5_QUAL": 5, "DARK2_6_QUAL": 6, "DARK2_7_QUAL": 7, "DARK2_8_QUAL": 8, "GNBU_3_SEQ": 3, "GNBU_4_SEQ": 4, "GNBU_5_SEQ": 5, "GNBU_6_SEQ": 6, "GNBU_7_SEQ": 7, "GNBU_8_SEQ": 8, "GNBU_9_SEQ": 9, "GREENS_3_SEQ": 3, "GREENS_4_SEQ": 4, "GREENS_5_SEQ": 5, "GREENS_6_SEQ": 6, "GREENS_7_SEQ": 7, "GREENS_8_SEQ": 8, "GREENS_9_SEQ": 9, "GREYS_3_SEQ": 3, "GREYS_4_SEQ": 4, "GREYS_5_SEQ": 5, "GREYS_6_SEQ": 6, "GREYS_7_SEQ": 7, "GREYS_8_SEQ": 8, "GREYS_9_SEQ": 9, "ORANGES_3_SEQ": 3, "ORANGES_4_SEQ": 4, "ORANGES_5_SEQ": 5, "ORANGES_6_SEQ": 6, "ORANGES_7_SEQ": 7, "ORANGES_8_SEQ": 8, "ORANGES_9_SEQ": 9, "ORRD_3_SEQ": 3, "ORRD_4_SEQ": 4, "ORRD_5_SEQ": 5, "ORRD_6_SEQ": 6, "ORRD_7_SEQ": 7, "ORRD_8_SEQ": 8, "ORRD_9_SEQ": 9, "PAIRED_3_QUAL": 3, "PAIRED_4_QUAL": 4, "PAIRED_5_QUAL": 5, "PAIRED_6_QUAL": 6, "PAIRED_7_QUAL": 7, "PAIRED_8_QUAL": 8, "PAIRED_9_QUAL": 9, "PAIRED_10_QUAL": 10, "PAIRED_11_QUAL": 11, "PAIRED_12_QUAL": 12, "PASTEL1_3_QUAL": 3, "PASTEL1_4_QUAL": 4, "PASTEL1_5_QUAL": 5, "PASTEL1_6_QUAL": 6, "PASTEL1_7_QUAL": 7, "PASTEL1_8_QUAL": 8, "PASTEL1_9_QUAL": 9, "PASTEL2_3_QUAL": 3, "PASTEL2_4_QUAL": 4, "PASTEL2_5_QUAL": 5, "PASTEL2_6_QUAL": 6, "PASTEL2_7_QUAL": 7, "PASTEL2_8_QUAL": 8, "PIYG_3_DIV": 3, "PIYG_4_DIV": 4, "PIYG_5_DIV": 5, "PIYG_6_DIV": 6, "PIYG_7_DIV": 7, "PIYG_8_DIV": 8, "PIYG_9_DIV": 9, "PIYG_10_DIV": 10, "PIYG_11_DIV": 11, "PRGN_3_DIV": 3, "PRGN_4_DIV": 4, "PRGN_5_DIV": 5, "PRGN_6_DIV": 6, "PRGN_7_DIV": 7, "PRGN_8_DIV": 8, "PRGN_9_DIV": 9, "PRGN_10_DIV": 10, "PRGN_11_DIV": 11, "PUBU_3_SEQ": 3, "PUBU_4_SEQ": 4, "PUBU_5_SEQ": 5, "PUBU_6_SEQ": 6, "PUBU_7_SEQ": 7, "PUBU_8_SEQ": 8, "PUBU_9_SEQ": 9, "PUBUGN_3_SEQ": 3, "PUBUGN_4_SEQ": 4, "PUBUGN_5_SEQ": 5, "PUBUGN_6_SEQ": 6, "PUBUGN_7_SEQ": 7, "PUBUGN_8_SEQ": 8, "PUBUGN_9_SEQ": 9, "PUOR_3_DIV": 3, "PUOR_4_DIV": 4, "PUOR_5_DIV": 5, "PUOR_6_DIV": 6, "PUOR_7_DIV": 7, "PUOR_8_DIV": 8, "PUOR_9_DIV": 9, "PUOR_10_DIV": 10, "PUOR_11_DIV": 11, "PURD_3_SEQ": 3, "PURD_4_SEQ": 4, "PURD_5_SEQ": 5, "PURD_6_SEQ": 6, "PURD_7_SEQ": 7, "PURD_8_SEQ": 8, "PURD_9_SEQ": 9, "PURPLES_3_SEQ": 3, "PURPLES_4_SEQ": 4, "PURPLES_5_SEQ": 5, "PURPLES_6_SEQ": 6, "PURPLES_7_SEQ": 7, "PURPLES_8_SEQ": 8, "PURPLES_9_SEQ": 9, "RDBU_3_DIV": 3, "RDBU_4_DIV": 4, "RDBU_5_DIV": 5, "RDBU_6_DIV": 6, "RDBU_7_DIV": 7, "RDBU_8_DIV": 8, "RDBU_9_DIV": 9, "RDBU_10_DIV": 10, "RDBU_11_DIV": 11, "RDGY_3_DIV": 3, "RDGY_4_DIV": 4, "RDGY_5_DIV": 5, "RDGY_6_DIV": 6, "RDGY_7_DIV": 7, "RDGY_8_DIV": 8, "RDGY_9_DIV": 9, "RDGY_10_DIV": 10, "RDGY_11_DIV": 11, "RDPU_3_SEQ": 3, "RDPU_4_SEQ": 4, "RDPU_5_SEQ": 5, "RDPU_6_SEQ": 6, "RDPU_7_SEQ": 7, "RDPU_8_SEQ": 8, "RDPU_9_SEQ": 9, "REDS_3_SEQ": 3, "REDS_4_SEQ": 4, "REDS_5_SEQ": 5, "REDS_6_SEQ": 6, "REDS_7_SEQ": 7, "REDS_8_SEQ": 8, "REDS_9_SEQ": 9, "RDYLBU_3_DIV": 3, "RDYLBU_4_DIV": 4, "RDYLBU_5_DIV": 5, "RDYLBU_6_DIV": 6, "RDYLBU_7_DIV": 7, "RDYLBU_8_DIV": 8, "RDYLBU_9_DIV": 9, "RDYLBU_10_DIV": 10, "RDYLBU_11_DIV": 11, "RDYLGN_3_DIV": 3, "RDYLGN_4_DIV": 4, "RDYLGN_5_DIV": 5, "RDYLGN_6_DIV": 6, "RDYLGN_7_DIV": 7, "RDYLGN_8_DIV": 8, "RDYLGN_9_DIV": 9, "RDYLGN_10_DIV": 10, "RDYLGN_11_DIV": 11, "SET1_3_QUAL": 3, "SET1_4_QUAL": 4, "SET1_5_QUAL": 5, "SET1_6_QUAL": 6, "SET1_7_QUAL": 7, "SET1_8_QUAL": 8, "SET1_9_QUAL": 9, "SET2_3_QUAL": 3, "SET2_4_QUAL": 4, "SET2_5_QUAL": 5, "SET2_6_QUAL": 6, "SET2_7_QUAL": 7, "SET2_8_QUAL": 8, "SET3_3_QUAL": 3, "SET3_4_QUAL": 4, "SET3_5_QUAL": 5, "SET3_6_QUAL": 6, "SET3_7_QUAL": 7, "SET3_8_QUAL": 8, "SET3_9_QUAL": 9, "SET3_10_QUAL": 10, "SET3_11_QUAL": 11, "SET3_12_QUAL": 12, "SPECTRAL_3_DIV": 3, "SPECTRAL_4_DIV": 4, "SPECTRAL_5_DIV": 5, "SPECTRAL_6_DIV": 6, "SPECTRAL_7_DIV": 7, "SPECTRAL_8_DIV": 8, "SPECTRAL_9_DIV": 9, "SPECTRAL_10_DIV": 10, "SPECTRAL_11_DIV": 11, "YLGN_3_SEQ": 3, "YLGN_4_SEQ": 4, "YLGN_5_SEQ": 5, "YLGN_6_SEQ": 6, "YLGN_7_SEQ": 7, "YLGN_8_SEQ": 8, "YLGN_9_SEQ": 9, "YLGNBU_3_SEQ": 3, "YLGNBU_4_SEQ": 4, "YLGNBU_5_SEQ": 5, "YLGNBU_6_SEQ": 6, "YLGNBU_7_SEQ": 7, "YLGNBU_8_SEQ": 8, "YLGNBU_9_SEQ": 9, "YLORBR_3_SEQ": 3, "YLORBR_4_SEQ": 4, "YLORBR_5_SEQ": 5, "YLORBR_6_SEQ": 6, "YLORBR_7_SEQ": 7, "YLORBR_8_SEQ": 8, "YLORBR_9_SEQ": 9, "YLORRD_3_SEQ": 3, "YLORRD_4_SEQ": 4, "YLORRD_5_SEQ": 5, "YLORRD_6_SEQ": 6, "YLORRD_7_SEQ": 7, "YLORRD_8_SEQ": 8, "YLORRD_9_SEQ": 9};
function readColors(text,maxK,graphic){
  const map=new Map(),gray=graphic?.GRAYSCALE===1;
  for(const [i,line] of text.split(/\r\n?|\n/).entries()){
    if(!line.trim())continue;
    const [number,value,...other]=line.trim().split(/\s+/);
    if(!/^[1-9]\d*$/.test(number)||!Number.isSafeInteger(+number)||!value||other.length)
      throw Error('Colors file line '+(i+1)+' needs a positive cluster ID and one color, for example 1 blue.');
    const color=value.toUpperCase();
    if(gray){
      if(!/^(?:0(?:\.\d+)?|1(?:\.0+)?|\.\d+)$/.test(value)||value.length>30)
        throw Error('GRAYSCALE 1 needs a shade from 0 to 1 for each cluster. Remove the colors file for automatic shades.');
    }else if(!standardColors.has(color)){
      const m=color.match(/^([A-Z0-9]+_([0-9]+)_(?:SEQ|DIV|QUAL))_([1-9]\d*)$/);
      if(!m||+m[3]>brewerSizes[m[1]]||!Object.hasOwn(brewerSizes,m[1]))
        throw Error('Unknown DISTRUCT color on line '+(i+1)+'. Use a name such as blue, dark_orange or color58.');
      if(graphic?.PRINT_COLOR_BREWER===0)throw Error('Set PRINT_COLOR_BREWER to 1 to use ColorBrewer names.');
    }
    map.set(+number,value);
  }
  if(!map.size)throw Error('The colors file is empty.');
  const rows=[...map].sort(([a],[b])=>a-b);
  if(rows.length<maxK||rows.some(([id],i)=>id!==i+1))
    return {warning:'The colors file needs consecutive IDs starting at 1 through at least '+maxK+'. The default palette was used.'};
  return {palette:rows.map(([id,v])=>id+' '+v+'\n').join('')};
}
