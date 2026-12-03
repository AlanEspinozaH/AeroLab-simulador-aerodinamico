import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdir,mkdtemp,readFile,writeFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {decodeCase} from '../src/cfd/cfd-case.js';
import {cellCenter} from '../src/probe/field-coordinates.js';

const root=path.resolve('dist');
const mount='/AeroLab-simulador-aerodinamico/';
const evidence='data/work/drivaerml/run_1/browser';
const study=new URL('../dist/cfd/drivaerml/run_1/',import.meta.url);
const read=name=>readFile(new URL(name,study));
const buffer=bytes=>bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength);
const metadata=JSON.parse(await read('metadata.json'));
const data=decodeCase(metadata,buffer(await read('velocity.bin')),buffer(await read('validity.bin')));
const {grid}=data.provider.metadata;
await mkdir(evidence,{recursive:true});

const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css',
  '.json':'application/json','.png':'image/png','.glb':'model/gltf-binary'};
const server=createServer(async(request,response)=>{
  const {pathname}=new URL(request.url,'http://localhost');
  if (pathname==='/favicon.ico') return response.writeHead(204).end();
  const file=path.resolve(root,pathname.slice(mount.length)||'index.html');
  if (!pathname.startsWith(mount) || !file.startsWith(root+path.sep)) return response.writeHead(404).end();
  try {
    const body=await readFile(file);
    response.writeHead(200,{'Content-Type':mime[path.extname(file)]??'application/octet-stream'}).end(body);
  } catch {response.writeHead(404).end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const base=`http://127.0.0.1:${server.address().port}${mount}`;
const scratch=await mkdtemp(path.join(tmpdir(),'aerolab-cfd-'));
const chrome=spawn(process.env.CHROME_PATH??'C:/Program Files/Google/Chrome/Application/chrome.exe',[
  '--headless=new','--remote-debugging-port=0',`--user-data-dir=${scratch}`,'--no-first-run',
  '--disable-background-networking','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','about:blank',
],{windowsHide:true,stdio:['ignore','ignore','pipe']});

let socket, sequence=0;
const requests=new Map(), responses=[], errors=[], warnings=[];
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
function send(method,params={}) {
  const id=++sequence;
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(new Error(`Tiempo agotado: ${method}`)),18000);
    requests.set(id,{resolve,reject,timer});
    socket.send(JSON.stringify({id,method,params}));
  });
}
async function evaluate(expression) {
  const {result,exceptionDetails}=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
  if (exceptionDetails) throw new Error(exceptionDetails.exception?.description??exceptionDetails.text);
  return result.value;
}
async function until(expression) {
  const deadline=Date.now()+17000;
  do {if (await evaluate(expression)) return; await delay(90);} while (Date.now()<deadline);
  throw new Error(`Tiempo agotado: ${expression}\n${errors.join('\n')}`);
}
async function screenshot(name) {
  const {data:image}=await send('Page.captureScreenshot',{format:'png'});
  await writeFile(path.join(evidence,`${name}.png`),Buffer.from(image,'base64'));
}
const click=id=>evaluate(`document.getElementById('${id}').click()`);
const navigate=name=>evaluate(`document.querySelector('nav a[href="./${name}.html"]').click()`);
const profile=(width,height,mobile=false)=>send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile});
async function mouse(x,y) {
  await send('Input.dispatchMouseEvent',{type:'mousePressed',x,y,button:'left',buttons:1,clickCount:1});
  await send('Input.dispatchMouseEvent',{type:'mouseReleased',x,y,button:'left',clickCount:1});
}
async function pick(x,vertical,status,name) {
  const rect=await evaluate("document.querySelector('#cfd-viewport canvas').getBoundingClientRect().toJSON()");
  const halfHeight=Math.max(grid.height*.64,grid.width*.54/(rect.width/rect.height));
  const sx=rect.x+rect.width/2+(x-grid.xMin-grid.width/2)*rect.height/(2*halfHeight);
  const sy=rect.y+rect.height/2-(vertical-grid.verticalMin-grid.height/2)*rect.height/(2*halfHeight);
  await mouse(sx,sy);
  await until(`document.getElementById('cfd-probe-status').dataset.status==='${status}'`);
  const expected=data.provider.query(x,vertical);
  const display=await evaluate("document.getElementById('cfd-speed').textContent");
  if (status==='valid') {
    assert(Math.abs(parseFloat(display.replace(',','.'))-expected.magnitude)<.03);
  } else {
    assert.equal(display,'—');
  }
  await screenshot(name);
  console.log(name,{x,vertical,status,display});
}
function representative(flag,accept=()=>true) {
  let isolated;
  for (let row=0;row<grid.rows;row++) {
    for (let col=0;col<grid.columns;col++) {
      const pos=cellCenter(grid,col,row);
      const k=row*grid.columns+col;
      if (data.validity[k]!==flag || !accept(pos)) continue;
      if (row>0 && row<grid.rows-1 && col>0 && col<grid.columns-1 &&
          [-1,1,-grid.columns,grid.columns].every(d=>data.validity[k+d]===flag)) return pos;
      isolated??=pos;
    }
  }
  if (isolated) return isolated;
  throw new Error(`Sin punto representativo para la máscara ${flag}`);
}

try {
  const address=await new Promise((resolve,reject)=>{
    const timeout=setTimeout(()=>reject(new Error('Chrome DevTools no inició')),14000);
    chrome.once('error',reject);
    chrome.once('exit',code=>reject(new Error(`Chrome terminó con código ${code}`)));
    chrome.stderr.on('data',data=>{
      const match=data.toString().match(/DevTools listening on ws:\/\/(127\.0\.0\.1:\d+)/);
      if (match) {clearTimeout(timeout);resolve(match[1]);}
    });
  });
  const tabs=await (await fetch(`http://${address}/json/list`)).json();
  socket=new WebSocket(tabs.find(tab=>tab.type==='page').webSocketDebuggerUrl);
  await new Promise((resolve,reject)=>{socket.onopen=resolve;socket.onerror=reject;});
  socket.onmessage=({data})=>{
    const message=JSON.parse(data);
    const waiting=requests.get(message.id);
    if (waiting) {
      clearTimeout(waiting.timer);
      requests.delete(message.id);
      if (message.error) waiting.reject(new Error(JSON.stringify(message.error)));
      else waiting.resolve(message.result);
    } else if (message.method==='Runtime.exceptionThrown') {
      errors.push(message.params.exceptionDetails.exception?.description??message.params.exceptionDetails.text);
    } else if (message.method==='Runtime.consoleAPICalled' && message.params.type==='error') {
      errors.push(message.params.args.map(arg=>arg.description??arg.value).join(' '));
    } else if (message.method==='Log.entryAdded') {
      const {level,text}=message.params.entry;
      if (level==='error') errors.push(text);
      if (level==='warning') warnings.push(text);
    } else if (message.method==='Network.responseReceived') {
      responses.push(message.params.response);
    }
  };
  await Promise.all([send('Page.enable'),send('Runtime.enable'),send('Network.enable'),send('Log.enable')]);
  console.log((await send('Browser.getVersion')).product);
  await send('Page.addScriptToEvaluateOnNewDocument',{source:`
    sessionStorage.cameraRequests ??= '0';
    if (navigator.mediaDevices) navigator.mediaDevices.getUserMedia=()=>{
      sessionStorage.cameraRequests=String(Number(sessionStorage.cameraRequests)+1);
      return Promise.reject(new Error('Solicitud de cámara inesperada'));
    };
  `});
  await profile(1440,960);
  await send('Page.navigate',{url:base+'index.html'});
  await until("!!document.querySelector('#viewport canvas') && parseFloat(document.querySelector('#time').textContent)>0");
  await click('pause');
  await evaluate(`for (const [id,value] of [['kind','empty'],['camera','section']]) {
    const control=document.getElementById(id);control.value=value;control.dispatchEvent(new Event('change'));
  }`);
  await click('enableProbe');
  const screen=await evaluate("document.querySelector('#viewport canvas').getBoundingClientRect().toJSON()");
  await mouse(screen.x+screen.width/2,screen.y+screen.height/2);
  assert.equal(await evaluate("document.querySelector('[data-probe=magnitude]').textContent"),'4.00 m/s');
  await navigate('cfd');
  await until("document.getElementById('cfd-viewport')?.dataset.ready==='true'");
  for (const file of ['metadata.json','velocity.bin','validity.bin','vehicle.glb']) {
    assert(responses.some(response=>response.url.endsWith('/'+file) && response.status===200),file);
  }
  await screenshot('01-vehiculo-3d');
  await click('cfd-section');
  assert.equal(await evaluate("document.getElementById('cfd-viewport').dataset.camera"),'section');
  await screenshot('02-corte-longitudinal');
  const free=data.provider.query(grid.xMin+.57,2.62);
  assert.equal(free.status,'valid');
  const inlet=cellCenter(grid,free.cell.column,free.cell.row);
  await pick(inlet.x,inlet.vertical,'valid','03-sonda-flujo-libre');
  const wake=representative(1,({x,vertical})=>x>4.15 && x<5.6 && vertical>.12 && vertical<.8 &&
    data.provider.query(x,vertical).magnitude<25);
  await pick(wake.x,wake.vertical,'valid','04-sonda-estela');
  for (const [flag,status,name] of [[2,'solid','05-solido'],[0,'no-data','06-sin-datos']]) {
    await click('cfd-vehicle');
    const point=representative(flag);
    await pick(point.x,point.vertical,status,name);
    await click('cfd-vehicle');
  }
  await evaluate(`{
    const opacity=document.getElementById('cfd-opacity');
    opacity.value='0';opacity.dispatchEvent(new Event('input'));
  }`);
  assert.equal(await evaluate("document.getElementById('cfd-probe-status').dataset.status"),'plane-unavailable');
  await evaluate(`document.getElementById('cfd-opacity').value='79';
    document.getElementById('cfd-opacity').dispatchEvent(new Event('input'));`);
  await profile(420,970,true);
  await until("document.querySelector('#cfd-viewport canvas').width<430");
  await screenshot('07-corte-movil-emulado');
  await navigate('ar');
  await until("document.getElementById('ar-state')?.dataset.state==='idle'");
  await navigate('index');
  await until("!!document.querySelector('#viewport canvas')");
  assert.equal(await evaluate('sessionStorage.cameraRequests'),'0');
  assert(responses.every(response=>!response.url.includes('ar-tracking')));
  assert.deepEqual(errors,[]);
  assert.deepEqual(warnings.filter(warning=>/GL_INVALID_|GL_OUT_OF_MEMORY/.test(warning)),[]);
  console.log('Navegación, túnel, GLB, sonda y AR en reposo: OK. Capturas:',evidence);
} finally {
  for (const request of requests.values()) clearTimeout(request.timer);
  socket?.close();
  server.closeAllConnections();
  server.close();
  chrome.kill();
}
