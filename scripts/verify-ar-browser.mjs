import assert from 'node:assert/strict';
import {spawn,spawnSync} from 'node:child_process';
import {mkdir,mkdtemp,readFile,readdir,unlink,writeFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {Matrix4,Vector3} from 'three';
import {decodeCase} from '../src/cfd/cfd-case.js';
import {cellCenter} from '../src/probe/field-coordinates.js';

const smoke=process.argv.includes('--smoke');
const scratch=await mkdtemp(path.join(tmpdir(),'aerolab-ar-'));
const evidence=path.resolve('data/work/drivaerml/run_1/ar-browser');
const video=path.join(scratch,'target-blank-target.y4m');
let provider;
if(!smoke) {
  await mkdir(evidence,{recursive:true});
  const root=new URL('../dist/cfd/drivaerml/run_1/',import.meta.url);
  const read=name=>readFile(new URL(name,root));
  const buffer=bytes=>bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength);
  provider=decodeCase(JSON.parse(await read('metadata.json')),buffer(await read('velocity.bin')),
    buffer(await read('validity.bin'))).provider;
  const filter='[0:v]scale=320:-2,pad=640:480:(ow-iw)/2:(oh-ih)/2:color=0x18232d,setsar=1,format=yuv420p,'+
    'trim=duration=20,split=2[a][c];[1:v]trim=duration=7[b];[a][b][c]concat=n=3:v=1:a=0[out]';
  const result=spawnSync('ffmpeg',['-v','error','-loop','1','-framerate','10','-i','public/targets/target.png',
    '-f','lavfi','-i','color=c=0x18232d:s=640x480:r=10','-filter_complex',filter,'-map','[out]',video],
    {windowsHide:true,encoding:'utf8'});
  if(result.error || result.status!==0) throw result.error??new Error(result.stderr);
}
const mount='/AeroLab-simulador-aerodinamico/';
const root=path.resolve('dist');
const types={'.js':'text/javascript','.css':'text/css','.html':'text/html','.png':'image/png',
  '.json':'application/json','.glb':'model/gltf-binary','.mind':'application/octet-stream','.txt':'text/plain; charset=utf-8'};
let holdField=false, delayedFields=0;
const server=createServer(async(req,res)=>{
  const {pathname}=new URL(req.url,'http://localhost');
  if(pathname==='/favicon.ico') return res.writeHead(204).end();
  if(!pathname.startsWith(mount)) return res.writeHead(404).end();
  const file=path.resolve(root,pathname.slice(mount.length)||'index.html');
  if(!file.startsWith(root+path.sep)) return res.writeHead(404).end();
  try {
    if (holdField && pathname.endsWith('/velocity.bin')) {
      delayedFields++;
      await new Promise(resolve=>setTimeout(resolve,2200));
      if (res.destroyed) return;
    }
    const content=await readFile(file);
    res.writeHead(200,{'Content-Type':types[path.extname(file)]??'application/octet-stream','Cache-Control':'no-store'}).end(content);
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
  const statuses=await evaluate("[...document.querySelectorAll('[role=status]')].map(node=>node.textContent)");
  throw new Error(`Timeout ${expression}. ${statuses.join(' / ')}. ${errors.join('\n')}`);
}
async function screenshot(name) {
  const {cssContentSize:{width,height}}=await send('Page.getLayoutMetrics');
  const {data}=await send('Page.captureScreenshot',{
    format:'png',captureBeyondViewport:true,clip:{x:0,y:0,width,height,scale:1},
  });
  await writeFile(path.join(evidence,`${name}.png`),Buffer.from(data,'base64'));
}
const click=id=>evaluate(`document.getElementById('${id}').click()`);
const go=page=>send('Page.navigate',{url:`${origin}${mount}${page}`});
const state=()=>evaluate("document.querySelector('#ar-state').dataset.state");
const whenState=(value,timeout)=>waitFor(`document.querySelector('#ar-state')?.dataset.state==='${value}'`,timeout);
const touches=(type,points=[])=>send('Input.dispatchTouchEvent',{type,touchPoints:points});
const stateOfTracks=()=>evaluate('window.arTest.tracks.map(track=>track.readyState)');
const whenReading=status=>waitFor(`document.querySelector('#ar-probe-status').dataset.status==='${status}'`,4000);
const decimal=new Intl.NumberFormat('es-PE',{minimumFractionDigits:2,maximumFractionDigits:2});

async function projectedTouch(x,z) {
  const {pose,rect}=await evaluate(`({pose:arTest.pose,rect:document.querySelector('#ar-stage canvas').getBoundingClientRect().toJSON()})`);
  const {grid}=provider.metadata;
  const transform=new Matrix4().fromArray(pose.projection).multiply(new Matrix4().fromArray(pose.modelView));
  const ndc=new Vector3(x-grid.xMin-grid.width/2,z-grid.verticalMin-grid.height/2,0).applyMatrix4(transform);
  assert(Math.abs(ndc.x)<.98 && Math.abs(ndc.y)<.98,`Punto de prueba recortado: ${x}, ${z} (${ndc.x}, ${ndc.y})`);
  return {x:rect.x+(ndc.x+1)*rect.width/2,y:rect.y+(1-ndc.y)*rect.height/2,id:1};
}

async function pick(x,z,expectedStatus='valid') {
  const touch=await projectedTouch(x,z);
  await touches('touchStart',[touch]);
  await touches('touchEnd');
  await whenReading(expectedStatus);
  const readout=await evaluate(`Object.fromEntries(
    ['position','cell','vector','speed','projected','angle'].map(id=>[id,document.getElementById('ar-'+id).textContent])
  )`);
  if (readout.position==='—') return readout;
  const [observedX,observedY,observedZ]=readout.position.split(' · ').map(value=>Number(value.replace(',','.')));
  assert(Math.hypot(observedX-x,observedZ-z)<.16,JSON.stringify(readout));
  assert.equal(observedY,provider.metadata.coordinateSystem.planeOffset);
  const [column,row]=readout.cell.split(' · ').map(Number);
  const center=cellCenter(provider.metadata.grid,column,row);
  const sample=provider.query(center.x,center.vertical);
  assert.equal(sample.status,expectedStatus);
  if (expectedStatus==='valid') {
    const {velocity,magnitude,projectedMagnitude,angle}=sample;
    assert.equal(readout.vector,[velocity.x,velocity.y,velocity.z].map(decimal.format).join(' · '));
    assert.equal(readout.speed,`${decimal.format(magnitude)} m/s`);
    assert.equal(readout.projected,`${decimal.format(projectedMagnitude)} m/s`);
    assert.equal(readout.angle,angle===null ? 'Indefinido' : `${decimal.format(angle*180/Math.PI)}°`);
  } else {
    assert.equal(readout.speed,'—');
  }
  return readout;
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
      window.arTest={requests:[],tracks:[],vehicleDraws:0};
      if (navigator.mediaDevices) {
        const original=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
        navigator.mediaDevices.getUserMedia=async constraints=>{
          arTest.requests.push(constraints);
          const stream=await original(constraints);
          arTest.tracks.push(...stream.getTracks());
          return stream;
        };
      }
      // Observe the plane's WebGL uniforms without replacing the renderer,
      // tracker, touch input or application raycast.
      const gl=WebGL2RenderingContext.prototype;
      const locationOf=gl.getUniformLocation, upload=gl.uniformMatrix4fv, draw=gl.drawElements;
      const locations=new WeakMap(), textured=new WeakMap();
      const arCanvas=context=>context.canvas.classList?.contains('ar-canvas');
      gl.getUniformLocation=function(program,name) {
        const location=locationOf.call(this,program,name);
        if (location && arCanvas(this)) {
          if (name==='map') textured.set(program,{});
          if (name==='projectionMatrix' || name==='modelViewMatrix') locations.set(location,{program,name});
        }
        return location;
      };
      gl.uniformMatrix4fv=function(location,transpose,values,...args) {
        const binding=locations.get(location);
        const matrices=binding && textured.get(binding.program);
        if (matrices) {
          matrices[binding.name==='projectionMatrix' ? 'projection' : 'modelView']=Array.from(values).slice(0,16);
          if (matrices.projection && matrices.modelView) arTest.pose=matrices;
        }
        return upload.call(this,location,transpose,values,...args);
      };
      gl.drawElements=function(mode,count,...args) {
        if (arCanvas(this) && count===255000) arTest.vehicleDraws++;
        return draw.call(this,mode,count,...args);
      };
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

    await evaluate("document.querySelector('nav a[href=\"./ar.html\"]').click()");
    await whenState('idle');
    assert.equal(await evaluate('arTest.requests.length'),0);
    assert(resources.every(resource=>!resource.url.includes('ar-tracking') && !resource.url.endsWith('target.mind') &&
      !resource.url.includes('/drivaerml/run_1/')));
    assert(resources.some(resource=>resource.url.endsWith('/targets/target.png') && resource.status===200));
    await screenshot('01-ar-reposo');
    await send('Browser.setPermission',{permission:{name:'camera'},setting:'denied',origin});
    await click('ar-start');
    await whenState('error');
    assert.match(await evaluate("document.querySelector('#ar-state').textContent"),/permiso.*denegado/i);
    assert.deepEqual(await stateOfTracks(),[]);
    console.log('Cámara: denegación nativa gestionada, sin pistas abiertas.');

    await send('Browser.setPermission',{permission:{name:'camera'},setting:'granted',origin});
    await send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:2});
    holdField=true;
    await click('ar-start');
    for (let i=0;i<100 && !delayedFields;i++) await delay(100);
    assert.equal(delayedFields,1);
    await click('ar-stop');
    await whenState('idle');
    holdField=false;
    assert.deepEqual(await stateOfTracks(),['ended']);
    assert.equal(await evaluate("document.querySelectorAll('#ar-stage canvas, #ar-stage video').length"),0);
    assert.equal(await evaluate("document.getElementById('ar-legend').hidden"),true);
    console.log('Cancelación durante velocity.bin: pista cerrada y escena descartada.');

    await send('Emulation.setDeviceMetricsOverride',{width:1240,height:940,deviceScaleFactor:1,mobile:false});
    await click('ar-start');
    await whenState('found',26000);
    await waitFor("!!arTest.pose && arTest.vehicleDraws>0");
    await delay(450);
    assert.deepEqual(await evaluate('arTest.requests.at(-1)'),{audio:false,video:{facingMode:{ideal:'environment'}}});
    assert(resources.some(resource=>resource.url.endsWith('/targets/target.mind') && resource.status===200));
    for (const file of ['metadata.json','velocity.bin','validity.bin','vehicle.glb']) {
      assert(resources.some(resource=>resource.url.endsWith('/'+file) && resource.status===200),file);
    }
    assert.equal(await evaluate("document.querySelectorAll('#ar-stage canvas').length"),1);
    await screenshot('02-drivaerml-anclado');
    const free=await pick(-1.7,2.3);
    await screenshot('03-ar-flujo-libre');
    const wake=await pick(4.22,.28);
    await screenshot('04-ar-estela');
    console.log('Sonda AR contra el proveedor DrivAerML:',{free,wake});
    const frames=await evaluate(`new Promise(resolve=>{
      let start,frames=0;
      function step(now) {
        start??=now;
        frames++;
        if (now-start<1000) requestAnimationFrame(step);
        else resolve(Math.round(1000*(frames-1)/(now-start)));
      }
      requestAnimationFrame(step);
    })`);
    console.log('Cadencia rAF aproximada con SwiftShader:',frames,'Hz');

    await pick(1,.55,'occluded');
    await click('ar-vehicle');
    const draws=await evaluate('arTest.vehicleDraws');
    await delay(140);
    assert.equal(await evaluate('arTest.vehicleDraws'),draws);
    await pick(1,.55,'solid');
    await screenshot('05-ar-carroceria-oculta');
    await click('ar-field');
    await whenReading('plane-unavailable');
    const hiddenTouch=await projectedTouch(-1.7,2.3);
    await touches('touchStart',[hiddenTouch]);
    await touches('touchEnd');
    assert.equal(await evaluate("document.querySelector('#ar-position').textContent"),'—');
    await click('ar-field');
    const setOpacity=value=>evaluate(`{
      const opacity=document.getElementById('ar-opacity');
      opacity.value='${value}'; opacity.dispatchEvent(new Event('input'));
    }`);
    await setOpacity(0);
    await whenReading('plane-unavailable');
    await touches('touchStart',[hiddenTouch]);
    await touches('touchEnd');
    assert.equal(await evaluate("document.querySelector('#ar-position').textContent"),'—');
    await setOpacity(78);
    await click('ar-vehicle');
    await pick(4.22,.28);

    const touch=await projectedTouch(-1.7,2.3);
    await touches('touchStart',[touch]);
    await whenState('lost',28000);
    assert.equal(await evaluate("document.querySelector('#ar-position').textContent"),'—');
    await screenshot('06-ar-imagen-perdida');
    await whenState('found',25000);
    await touches('touchEnd');
    assert.equal(await evaluate("document.querySelector('#ar-position').textContent"),'—');
    await delay(650);
    await pick(-1.7,2.3);
    console.log('MindAR detectó la tarjeta, limpió la sonda al perderla y volvió a aceptar toques al recuperarla.');

    await click('ar-stop');
    await whenState('idle');
    assert.deepEqual(await stateOfTracks(),['ended','ended']);
    assert.equal(await evaluate("document.querySelectorAll('#ar-stage canvas, #ar-stage video').length"),0);
    await click('ar-start');
    await whenState('found',26000);
    assert.deepEqual(await stateOfTracks(),['ended','ended','live']);
    await send('Emulation.setDeviceMetricsOverride',{width:410,height:880,deviceScaleFactor:1,mobile:true});
    await delay(650);
    assert.equal(await state(),'found');
    await pick(4.22,.28);
    await screenshot('07-ar-movil-vertical');
    await send('Emulation.setDeviceMetricsOverride',{width:930,height:640,deviceScaleFactor:1,mobile:true});
    await delay(420);
    assert.equal(await state(),'found');
    assert.equal(await evaluate(`{
      const stage=document.querySelector('#ar-stage');
      const c=stage.querySelector('canvas').getBoundingClientRect();
      const v=stage.querySelector('video').getBoundingClientRect();
      c.width===stage.clientWidth && c.height===stage.clientHeight &&
      v.width>=c.width && v.height>=c.height && (v.width>c.width || v.height>c.height);
    }`),true);
    await pick(4.22,.28);
    await screenshot('08-ar-movil-horizontal');
    await evaluate(`window.addEventListener('pagehide',()=>sessionStorage.arTrackStates=
      JSON.stringify(arTest.tracks.map(track=>track.readyState)),{once:true})`);
    await evaluate("document.querySelector('nav a[href=\"./cfd.html\"]').click()");
    await waitFor("document.getElementById('cfd-viewport')?.dataset.ready==='true'");
    assert.deepEqual(await evaluate('JSON.parse(sessionStorage.arTrackStates)'),['ended','ended','ended']);
    assert.equal(await evaluate('arTest.requests.length'),0);
    await go('targets/card.html');
    await waitFor("document.querySelector('#target-card')?.complete");
    assert.equal(await evaluate(`{
      const image=document.getElementById('target-card');
      image.naturalWidth>0 && image.clientWidth>image.clientHeight && getComputedStyle(image).imageOrientation==='none';
    }`),true);
    assert.equal(await evaluate('arTest.requests.length'),0);
    assert.deepEqual(errors,[]);
    assert.deepEqual(warnings.filter(warning=>/GL_INVALID_|GL_OUT_OF_MEMORY|CONTEXT_LOST_WEBGL/.test(warning)),[]);
    console.log('Reinicio, recorte al redimensionar y cierre por pagehide: OK. Pistas liberadas.');
    console.log('Avisos de Chrome/tfjs:',[...new Set(warnings.map(w=>w.replace(/\[\.WebGL-0x[0-9a-f]+\]/i,'[WebGL]')))]);
    console.log('Evidencia:',evidence);
  }
} finally {
  for(const request of pending.values()) clearTimeout(request.timer);
  ws?.close();
  server.closeAllConnections();server.close();chrome.kill();
  if(!smoke) await unlink(video).catch(()=>{});
}
