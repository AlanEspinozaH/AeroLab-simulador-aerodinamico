import assert from 'node:assert/strict';
import {spawn,spawnSync} from 'node:child_process';
import {mkdtemp,readFile,readdir,unlink,writeFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {tmpdir} from 'node:os';
import path from 'node:path';

const smoke=process.argv.includes('--smoke');
const scratch=await mkdtemp(path.join(tmpdir(),'aerolab-ar-'));
const video=path.join(scratch,'target-blank-target.y4m');
if(!smoke) {
  const filter='[0:v]scale=440:-2,pad=640:480:(ow-iw)/2:(oh-ih)/2:color=0x18232d,setsar=1,format=yuv420p,'+
    'trim=duration=12,split=2[a][c];[1:v]trim=duration=7[b];[a][b][c]concat=n=3:v=1:a=0[out]';
  const result=spawnSync('ffmpeg',['-v','error','-loop','1','-framerate','10','-i','public/targets/target.png',
    '-f','lavfi','-i','color=c=0x18232d:s=640x480:r=10','-filter_complex',filter,'-map','[out]',video],
    {windowsHide:true,encoding:'utf8'});
  if(result.error || result.status!==0) throw result.error??new Error(result.stderr);
}
const mount='/AeroLab-simulador-aerodinamico/';
const root=path.resolve('dist');
const types={'.js':'text/javascript','.css':'text/css','.html':'text/html','.png':'image/png',
  '.mind':'application/octet-stream','.txt':'text/plain; charset=utf-8'};
const server=createServer(async(req,res)=>{
  const {pathname}=new URL(req.url,'http://localhost');
  if(pathname==='/favicon.ico') return res.writeHead(204).end();
  if(!pathname.startsWith(mount)) return res.writeHead(404).end();
  const file=path.resolve(root,pathname.slice(mount.length)||'index.html');
  if(!file.startsWith(root+path.sep)) return res.writeHead(404).end();
  try {
    const content=await readFile(file);
    res.writeHead(200,{'Content-Type':types[path.extname(file)]}).end(content);
  } catch { res.writeHead(404).end(); }
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin=`http://127.0.0.1:${server.address().port}`;
const chromePath=process.env.CHROME_PATH??'C:/Program Files/Google/Chrome/Application/chrome.exe';
const chrome=spawn(chromePath,['--headless=new','--remote-debugging-port=0',`--user-data-dir=${path.join(scratch,'profile')}`,
  '--no-first-run','--disable-background-networking','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader',
  ...(smoke ? [] : ['--use-fake-device-for-media-stream',`--use-file-for-fake-video-capture=${video}`]),
  'about:blank'],{windowsHide:true,stdio:['ignore','ignore','pipe']});

const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const pending=new Map(), errors=[], warnings=[], resources=[];
let ws, requestId=0;
function send(method,params={}) {
  const id=++requestId;
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(new Error(`CDP timeout: ${method}`)),20000);
    pending.set(id,{resolve,reject,timer});
    ws.send(JSON.stringify({id,method,params}));
  });
}
async function evaluate(expression) {
  const {result,exceptionDetails}=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
  if(exceptionDetails) throw new Error(exceptionDetails.exception?.description??exceptionDetails.text);
  return result.value;
}
async function waitFor(expression,timeout=18000) {
  const limit=Date.now()+timeout;
  do {if(await evaluate(expression)) return;await delay(80);} while(Date.now()<limit);
  throw new Error(`Timeout ${expression}. Estado: ${await evaluate("document.querySelector('[role=status]')?.textContent")}. ${errors.join('\n')}`);
}
async function screenshot(name) {
  const {cssContentSize:{width,height}}=await send('Page.getLayoutMetrics');
  const {data}=await send('Page.captureScreenshot',{
    format:'png',captureBeyondViewport:true,clip:{x:0,y:0,width,height,scale:1},
  });
  await writeFile(path.join(scratch,`${name}.png`),Buffer.from(data,'base64'));
}
const click=id=>evaluate(`document.getElementById('${id}').click()`);
const go=page=>send('Page.navigate',{url:`${origin}${mount}${page}`});
const state=()=>evaluate("document.querySelector('#ar-state').dataset.state");
const whenState=(value,timeout)=>waitFor(`document.querySelector('#ar-state')?.dataset.state==='${value}'`,timeout);
const touches=(type,points=[])=>send('Input.dispatchTouchEvent',{type,touchPoints:points});
const stateOfTracks=()=>evaluate('window.arTest.tracks.map(track=>track.readyState)');
async function centerTouch() {
  return evaluate("{ const r=document.querySelector('#ar-stage canvas').getBoundingClientRect(); ({x:r.x+r.width/2,y:r.y+r.height/2,id:1}); }");
}

try {
  const host=await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(new Error('Chrome no inició DevTools')),14000);
    let diagnostics='';
    chrome.once('error',reject);
    chrome.once('exit',code=>{clearTimeout(timer);reject(new Error(`Chrome ${code}: ${diagnostics}`));});
    chrome.stderr.on('data',data=>{
      diagnostics+=data;
      const found=diagnostics.match(/DevTools listening on ws:\/\/(127\.0\.0\.1:\d+)/);
      if(found){clearTimeout(timer);resolve(found[1]);}
    });
  });
  const tabs=await (await fetch(`http://${host}/json/list`)).json();
  ws=new WebSocket(tabs.find(tab=>tab.type==='page').webSocketDebuggerUrl);
  await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject;});
  ws.onmessage=({data})=>{
    const message=JSON.parse(data), request=pending.get(message.id);
    if(request) {
      clearTimeout(request.timer);
      pending.delete(message.id);
      if(message.error) request.reject(new Error(JSON.stringify(message.error)));
      else request.resolve(message.result);
    } else if(message.method==='Runtime.exceptionThrown') {
      errors.push(message.params.exceptionDetails.exception?.description??message.params.exceptionDetails.text);
    } else if(message.method==='Runtime.consoleAPICalled' && ['error','warning'].includes(message.params.type)) {
      const text=message.params.args.map(arg=>arg.description??arg.value).join(' ');
      (message.params.type==='error' ? errors : warnings).push(text);
    } else if(message.method==='Log.entryAdded') {
      const {level,text}=message.params.entry;
      if(level==='error') errors.push(text);
      else if(level==='warning') warnings.push(text);
    } else if(message.method==='Network.responseReceived') {
      resources.push(message.params.response);
    }
  };
  await Promise.all([send('Runtime.enable'),send('Page.enable'),send('Log.enable'),send('Network.enable')]);
  console.log((await send('Browser.getVersion')).product);
  if(smoke) {
    await go('ar.html');
    await whenState('idle');
    const entry=(await readdir(path.join(root,'assets'))).find(name=>/^ar-tracking-.*\.js$/.test(name));
    assert(entry);
    assert(await evaluate(`import('./assets/${entry}').then(module=>typeof module.createMindARTracking==='function')`));
    assert.deepEqual(errors,[]);
    console.log('Importación ESM de MindAR con Three.js r180 en Chromium: OK');
  } else {
    await send('Page.addScriptToEvaluateOnNewDocument',{source:`
      window.arTest={requests:[],tracks:[]};
      if (navigator.mediaDevices) {
        const original=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
        navigator.mediaDevices.getUserMedia=async constraints=>{
          arTest.requests.push(constraints);
          const stream=await original(constraints);
          arTest.tracks.push(...stream.getTracks());
          return stream;
        };
      }
    `});
    await send('Emulation.setDeviceMetricsOverride',{width:1280,height:920,deviceScaleFactor:1,mobile:false});
    await go('index.html');
    await waitFor("!!document.querySelector('#viewport canvas') && parseFloat(document.querySelector('#time').textContent)>0");
    assert.equal(await evaluate('arTest.requests.length'),0);
    assert(resources.every(resource=>!resource.url.includes('ar-tracking')));
    await click('pause');
    await evaluate(`for(const [id,value] of [['kind','empty'],['camera','section']]) {
      const select=document.getElementById(id);select.value=value;select.dispatchEvent(new Event('change'));
    }`);
    await click('enableProbe');
    const screen=await evaluate("{const r=document.querySelector('#viewport canvas').getBoundingClientRect();({x:r.x+r.width/2,y:r.y+r.height/2});}");
    await send('Input.dispatchMouseEvent',{type:'mousePressed',...screen,button:'left',buttons:1,clickCount:1});
    await send('Input.dispatchMouseEvent',{type:'mouseReleased',...screen,button:'left',clickCount:1});
    assert.equal(await evaluate("document.querySelector('[data-probe=magnitude]').textContent"),'4.00 m/s');
    console.log('Túnel convencional: raycast de 4.00 m/s, cero solicitudes de cámara y cero módulos de seguimiento.');

    await go('ar.html');
    await whenState('idle');
    assert.equal(await evaluate('arTest.requests.length'),0);
    assert(resources.every(resource=>!resource.url.includes('ar-tracking') && !resource.url.endsWith('target.mind')));
    assert(resources.some(resource=>resource.url.endsWith('/targets/target.png') && resource.status===200));
    await send('Browser.setPermission',{permission:{name:'camera'},setting:'denied',origin});
    await click('ar-start');
    await whenState('error');
    assert.match(await evaluate("document.querySelector('#ar-state').textContent"),/permiso.*denegado/i);
    assert.deepEqual(await stateOfTracks(),[]);
    console.log('Cámara: denegación nativa gestionada, sin pistas abiertas.');

    await send('Browser.setPermission',{permission:{name:'camera'},setting:'granted',origin});
    await send('Emulation.setDeviceMetricsOverride',{width:410,height:880,deviceScaleFactor:1,mobile:true});
    await send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:2});
    await click('ar-start');
    await whenState('found',26000);
    assert.deepEqual(await evaluate('arTest.requests.at(-1)'),{audio:false,video:{facingMode:{ideal:'environment'}}});
    assert(resources.some(resource=>resource.url.endsWith('/targets/target.mind') && resource.status===200));
    assert.equal(await evaluate("document.querySelectorAll('#ar-stage canvas').length"),1);
    const touch=await centerTouch();
    await touches('touchStart',[touch]);
    await touches('touchEnd');
    await waitFor("document.querySelector('#ar-coordinates').value.startsWith('X ')");
    const first=await evaluate("document.querySelector('#ar-coordinates').value");
    await screenshot('ar-cubo-seleccionado');
    await touches('touchStart',[touch]);
    await whenState('lost',25000);
    await touches('touchEnd');
    assert.equal(await evaluate("document.querySelector('#ar-coordinates').value"),'—');
    await whenState('found',25000);
    await touches('touchStart',[await centerTouch()]);
    await touches('touchEnd');
    await waitFor("document.querySelector('#ar-coordinates').value.startsWith('X ')");
    console.log('MindAR detectó el PNG oficial en el vídeo de prueba, perdió el blanco y lo recuperó. Raycast táctil:',first);

    await click('ar-stop');
    await whenState('idle');
    assert.deepEqual(await stateOfTracks(),['ended']);
    assert.equal(await evaluate("document.querySelectorAll('#ar-stage canvas, #ar-stage video').length"),0);
    await click('ar-start');
    await whenState('found',26000);
    assert.deepEqual(await stateOfTracks(),['ended','live']);
    await send('Emulation.setDeviceMetricsOverride',{width:930,height:640,deviceScaleFactor:1,mobile:true});
    await delay(250);
    assert.equal(await state(),'found');
    assert.equal(await evaluate(`{
      const stage=document.querySelector('#ar-stage');
      const c=stage.querySelector('canvas').getBoundingClientRect();
      const v=stage.querySelector('video').getBoundingClientRect();
      c.width===stage.clientWidth && c.height===stage.clientHeight &&
      v.width>=c.width && v.height>=c.height && (v.width>c.width || v.height>c.height);
    }`),true);
    await touches('touchStart',[await centerTouch()]);
    await touches('touchEnd');
    await waitFor("document.querySelector('#ar-coordinates').value.startsWith('X ')");
    await evaluate(`window.addEventListener('pagehide',()=>sessionStorage.arTrackStates=
      JSON.stringify(arTest.tracks.map(track=>track.readyState)),{once:true})`);
    await go('index.html');
    await waitFor("!!document.querySelector('#viewport canvas')");
    assert.deepEqual(await evaluate('JSON.parse(sessionStorage.arTrackStates)'),['ended','ended']);
    assert.deepEqual(errors,[]);
    assert.deepEqual(warnings.filter(warning=>/GL_INVALID_|GL_OUT_OF_MEMORY|CONTEXT_LOST_WEBGL/.test(warning)),[]);
    console.log('Reinicio, recorte al redimensionar y cierre por pagehide: OK. Pistas liberadas.');
    console.log('Avisos de Chrome/tfjs:',[...new Set(warnings.map(w=>w.replace(/\[\.WebGL-0x[0-9a-f]+\]/i,'[WebGL]')))]);
    console.log('Evidencia:',path.join(scratch,'ar-cubo-seleccionado.png'));
  }
} finally {
  for(const request of pending.values()) clearTimeout(request.timer);
  ws?.close();
  server.closeAllConnections();server.close();chrome.kill();
  if(!smoke) await unlink(video).catch(()=>{});
}
