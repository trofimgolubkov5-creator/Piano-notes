(()=>{
const piano=document.getElementById('piano'),layer=document.getElementById('noteLayer'),work=document.getElementById('workspace');
const notes=['C4','C#4','D4','D#4','E4','F4','F#4','G4','G#4','A4','A#4','B4','C5','C#5','D5','D#5','E5','F5','F#5','G5','G#5','A5','A#5','B5'];
const whites=notes.filter(n=>!n.includes('#')),keymap=['1','2','3','4','5','6','7','8','9','0','q','w','e','r'];
const sampleRoots=['C4','D#4','F#4','A4','C5','D#5','F#5','A5','C6'];
const sampleUrls=Object.fromEntries(sampleRoots.map(n=>[n,`https://tonejs.github.io/audio/salamander/${n.replace('#','s')}.mp3`]));
let chart=[],ctx=null,bufferCache={},rawSampleCache={},embeddedSamples={},volume=.7,speed=1,flight=false,paused=false,playing=false,playStartCtxTime=0,playSpeed=1,nextNoteIndex=0,schedulerTimer=null,activeSources=new Set();
const midi=n=>{let m=n.match(/^([A-G])(#?)(\d)$/);return (+m[3]+1)*12+({C:0,D:2,E:4,F:5,G:7,A:9,B:11}[m[1]])+(m[2]?1:0)};
function audio(){if(!ctx)ctx=new (window.AudioContext||window.webkitAudioContext)();return ctx}
async function getSample(root){
 if(bufferCache[root])return bufferCache[root];
 const ac=audio();
 const res=await fetch(sampleUrls[root],{mode:'cors'});
 if(!res.ok)throw Error(`Не удалось загрузить ${root}: HTTP ${res.status}`);
 const bytes=await res.arrayBuffer();
 rawSampleCache[root]=bytes;
 bufferCache[root]=await ac.decodeAudioData(bytes.slice(0));
 return bufferCache[root]
}

function rootFor(n){let target=midi(n);return sampleRoots.reduce((best,r)=>Math.abs(midi(r)-target)<Math.abs(midi(best)-target)?r:best,sampleRoots[0])}
async function playSample(n,when=0,vel=.85){
 try{
  const ac=audio();
  if(ac.state!=='running')await ac.resume();
  const root=rootFor(n),buf=await getSample(root);
  const src=ac.createBufferSource(),gain=ac.createGain();
  src.buffer=buf;
  src.playbackRate.value=Math.pow(2,(midi(n)-midi(root))/12);
  gain.gain.value=volume*vel;
  src.connect(gain).connect(ac.destination);
  src.start(ac.currentTime+Math.max(0,when));
 }catch(err){console.warn('Sample piano unavailable',err);document.title='Piano Notes — audio sample unavailable'}
}
function add(n){let time=chart.length*.28;chart.push({note:n,time});render();playSample(n); }
function render(){layer.replaceChildren();let w=work.clientWidth||400,h=work.clientHeight||400;chart.forEach((item,i)=>{let el=document.createElement('div');el.className='note';let spacing=Math.max(24,Math.min(44,w/Math.max(1,chart.length)));let rowWidth=spacing*chart.length;let startX=Math.max(8,(w-rowWidth)/2);el.style.left=`${startX+i*spacing}px`;el.style.top=`${Math.max(8,h-34)}px`;el.style.animationDelay=`${(i%5)*-.16}s`;el.dataset.note=item.note;layer.appendChild(el)});document.getElementById('count').textContent=chart.length}
function build(){whites.forEach((n,i)=>{let k=document.createElement('div');k.className='key';k.innerHTML=`${n}<small>${keymap[i]||''}</small>`;k.dataset.note=n;k.addEventListener('pointerdown',e=>{e.preventDefault();k.classList.add('active');add(n)});k.addEventListener('pointerup',()=>k.classList.remove('active'));k.addEventListener('pointercancel',()=>k.classList.remove('active'));piano.appendChild(k)});
notes.filter(n=>n.includes('#')).forEach(n=>{let before=notes.slice(0,notes.indexOf(n)).filter(x=>!x.includes('#')).length;let k=document.createElement('div');k.className='key black';k.textContent=n;k.dataset.note=n;k.style.left=`${(before+.68)/whites.length*100}%`;k.style.transform='translateX(-50%)';k.addEventListener('pointerdown',e=>{e.preventDefault();e.stopPropagation();k.classList.add('active');add(n)});k.addEventListener('pointerup',()=>k.classList.remove('active'));piano.appendChild(k)})}
function stopScheduledPlayback(){
 if(schedulerTimer){clearInterval(schedulerTimer);schedulerTimer=null}
 for(const src of activeSources){try{src.stop()}catch(e){}}
 activeSources.clear();
 playing=false;
}
function scheduleChartNotes(){
 if(!ctx||!playing||ctx.state!=='running')return;
 const limit=ctx.currentTime+.14;
 while(nextNoteIndex<chart.length){
  const item=chart[nextNoteIndex];
  const at=playStartCtxTime+item.time/playSpeed;
  if(at>limit)break;
  const root=rootFor(item.note),buf=bufferCache[root];
  if(!buf){nextNoteIndex++;continue}
  const src=ctx.createBufferSource(),gain=ctx.createGain();
  src.buffer=buf;
  src.playbackRate.value=Math.pow(2,(midi(item.note)-midi(root))/12);
  gain.gain.value=volume*(item.velocity??.9);
  src.connect(gain).connect(ctx.destination);
  activeSources.add(src);
  src.onended=()=>activeSources.delete(src);
  src.start(Math.max(ctx.currentTime,at));
  nextNoteIndex++;
 }
 const endAt=playStartCtxTime+Math.max(...chart.map(n=>n.time))/playSpeed;
 if(nextNoteIndex>=chart.length&&ctx.currentTime>endAt+1.5)stopScheduledPlayback();
}
async function start(){
 if(!chart.length)return;
 const ac=audio();
 stopScheduledPlayback();
 paused=false;
 try{
  const roots=[...new Set(chart.map(n=>rootFor(n.note)))];
  await Promise.all(roots.map(getSample));
  if(ac.state!=='running')await ac.resume();
  playSpeed=speed;
  nextNoteIndex=0;
  playStartCtxTime=ac.currentTime+.08;
  playing=true;
  scheduleChartNotes();
  schedulerTimer=setInterval(scheduleChartNotes,25);
 }catch(err){
  stopScheduledPlayback();
  console.error(err);
  alert('Не удалось загрузить звуки из библиотеки Salamander. Проверь подключение к интернету.');
 }
}
function pause(){if(ctx&&playing){paused=true;if(schedulerTimer){clearInterval(schedulerTimer);schedulerTimer=null}ctx.suspend()}}
async function resume(){if(ctx&&paused){await ctx.resume();paused=false;if(playing)schedulerTimer=setInterval(scheduleChartNotes,25)}}
function toggleFly(){flight=!flight;work.classList.toggle('flight',flight)}
async function save(){
 if(!chart.length){alert('Нет нот для сохранения');return}
 const data={
   format:'PianoNotesChart',version:1,
   instrument:{name:'Salamander Grand Piano',type:'sampled-piano',library:'Tone.js Salamander'},
   notes:chart.map(n=>({note:n.note,time:n.time,velocity:.9})),
   duration:Math.max(...chart.map(n=>n.time))+2
 };
 const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'}),u=URL.createObjectURL(blob),a=document.createElement('a');
 a.href=u;a.download='piano-chart.json';a.click();setTimeout(()=>URL.revokeObjectURL(u),2000);
}
function load(file){
 const fr=new FileReader();
 fr.onload=async()=>{
  try{
   const d=JSON.parse(fr.result),arr=Array.isArray(d)?d:d.notes;
   if(!Array.isArray(arr))throw Error('notes missing');
   chart=arr.map(x=>({note:x.note||x.key,time:+(x.time??x.t??0)}))
    .filter(x=>notes.includes(x.note)&&Number.isFinite(x.time)&&x.time>=0)
    .sort((a,b)=>a.time-b.time);
   if(!chart.length)throw Error('no valid notes');
   bufferCache={};rawSampleCache={};embeddedSamples={};
   render();
   const roots=[...new Set(chart.map(n=>rootFor(n.note)))];
   try{
     await Promise.all(roots.map(getSample));
     document.title='Piano Notes';
   }catch(e){
     console.error('Library audio load failed:',e);
     alert('Не удалось загрузить звуки из библиотеки Salamander. Проверь подключение к интернету. Base64 в JSON не требуется.');
   }
  }catch(err){console.error(err);alert('Ошибка JSON: не найден корректный список нот')}
 };
 fr.readAsText(file)
}
// Export chart audio to MP3. The encoder is loaded from a fallback CDN if needed.
async function loadMp3Encoder(){
 if(window.lamejs?.Mp3Encoder) return window.lamejs;
 const urls=[
  'https://cdnjs.cloudflare.com/ajax/libs/lamejs/1.2.1/lame.min.js',
  'https://cdn.jsdelivr.net/npm/lamejs@1.2.1/lame.min.js'
 ];
 let lastError;
 for(const url of urls){
  try{
   await new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    script.src=url;
    script.async=true;
    script.onload=resolve;
    script.onerror=()=>reject(new Error('Не удалось загрузить MP3-кодер'));
    document.head.appendChild(script);
   });
   if(window.lamejs?.Mp3Encoder) return window.lamejs;
   throw new Error('MP3-кодер загрузился, но не инициализировался');
  }catch(e){lastError=e}
 }
 throw lastError||new Error('MP3-кодер недоступен');
}
async function exportMp3(){
 if(!chart.length){alert('Сначала загрузи или создай чарт.');return}
 const btn=document.getElementById('mp3');
 const oldText=btn.textContent;
 btn.disabled=true;btn.classList.add('busy');
 try{
  const encoderLib=await loadMp3Encoder();
  const roots=[...new Set(chart.map(n=>rootFor(n.note)))];
  await Promise.all(roots.map(getSample));
  const rate=44100;
  const duration=Math.max(...chart.map(n=>n.time/speed))+3;
  const frameCount=Math.ceil(rate*duration);
  const OfflineCtx=window.OfflineAudioContext||window.webkitOfflineAudioContext;
  if(!OfflineCtx)throw new Error('Этот браузер не поддерживает экспорт аудио');
  const off=new OfflineCtx(2,frameCount,rate);
  const master=off.createGain();
  master.gain.value=volume;
  master.connect(off.destination);
  for(const n of chart){
   const root=rootFor(n.note);
   const source=off.createBufferSource();
   const gain=off.createGain();
   source.buffer=bufferCache[root];
   source.playbackRate.value=Math.pow(2,(midi(n.note)-midi(root))/12);
   gain.gain.value=n.velocity??.9;
   source.connect(gain).connect(master);
   source.start(Math.max(0,n.time/speed));
  }
  const rendered=await off.startRendering();
  const left=rendered.getChannelData(0);
  const right=rendered.getChannelData(1);
  const encoder=new encoderLib.Mp3Encoder(2,rate,192);
  const chunks=[];
  const blockSize=1152;
  for(let i=0;i<left.length;i+=blockSize){
   const len=Math.min(blockSize,left.length-i);
   const l=new Int16Array(len),r=new Int16Array(len);
   for(let j=0;j<len;j++){
    l[j]=Math.max(-1,Math.min(1,left[i+j]))*32767;
    r[j]=Math.max(-1,Math.min(1,right[i+j]))*32767;
   }
   const data=encoder.encodeBuffer(l,r);
   if(data.length)chunks.push(new Uint8Array(data));
  }
  const tail=encoder.flush();
  if(tail.length)chunks.push(new Uint8Array(tail));
  const blob=new Blob(chunks,{type:'audio/mpeg'});
  if(blob.size<1000)throw new Error('MP3-файл получился пустым');
  const url=URL.createObjectURL(blob);
  // Mobile browsers often block automatic downloads after async encoding.
  // Keep a visible download link so the user can tap it directly.
  let oldLink=document.getElementById('mp3DownloadLink');
  if(oldLink)oldLink.remove();
  const a=document.createElement('a');
  a.id='mp3DownloadLink';
  a.href=url;
  a.download='piano-notes.mp3';
  a.textContent='Скачать MP3';
  a.style.cssText='position:fixed;z-index:99999;left:50%;bottom:20px;transform:translateX(-50%);padding:14px 22px;background:#f2f2f2;color:#111;border:2px solid #111;border-radius:10px;font:bold 16px Arial;text-decoration:none;box-shadow:0 3px 14px #0008';
  document.body.appendChild(a);
  btn.classList.remove('busy');btn.title='MP3 готов к скачиванию';
  setTimeout(()=>{if(document.body.contains(a))URL.revokeObjectURL(url)},120000);
 }catch(err){
  console.error('MP3 export failed:',err);
  alert('Не удалось создать MP3: '+(err?.message||String(err)));
 }finally{
  btn.disabled=false;btn.classList.remove('busy');
 }
}
document.querySelectorAll('button img, .filebtn img').forEach(img=>{img.addEventListener('error',()=>{img.hidden=true;img.parentElement.classList.add('icon-missing')},{once:true});});
build();render();
document.getElementById('play').addEventListener('click',()=>{if(paused)resume();else start()});document.getElementById('pause').addEventListener('click',pause);document.getElementById('restart').addEventListener('click',start);document.getElementById('flight').addEventListener('click',toggleFly);document.getElementById('save').onclick=save;document.getElementById('openFile').onchange=e=>{if(e.target.files[0])load(e.target.files[0]);e.target.value=''};document.getElementById('mp3').onclick=exportMp3;
document.getElementById('voiceVol').oninput=e=>volume=e.target.value/100;document.getElementById('speed').oninput=e=>speed=e.target.value/100;
document.addEventListener('keydown',e=>{if(e.repeat)return;if(e.code==='Space'){e.preventDefault();toggleFly();return}if(e.key.toLowerCase()==='b'){toggleFly();return}if(e.key.toLowerCase()==='a'){if(paused)resume();else start();return}if(e.key.toLowerCase()==='p'){pause();return}if(e.key==='Enter'){start();return}let i=keymap.indexOf(e.key.toLowerCase());if(i>=0&&i<whites.length)add(whites[i])});
window.addEventListener('resize',render);
})();
