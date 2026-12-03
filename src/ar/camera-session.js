const REAR_CAMERA={audio:false,video:{facingMode:{ideal:'environment'}}};

export function requestCamera() {
  if (!globalThis.isSecureContext) throw new DOMException('Contexto inseguro','SecurityError');
  if (!navigator.mediaDevices?.getUserMedia) throw new DOMException('Sin API de cámara','NotSupportedError');
  return navigator.mediaDevices.getUserMedia(REAR_CAMERA);
}

export function cameraErrorMessage(error) {
  switch (error?.name) {
    case 'SecurityError': return 'La cámara requiere HTTPS o localhost. Abre la página en un contexto seguro.';
    case 'NotAllowedError': return 'Permiso de cámara denegado. Revisa los permisos del sitio e inténtalo de nuevo.';
    case 'NotFoundError': return 'No se encontró una cámara disponible.';
    case 'NotReadableError':
    case 'TrackStartError': return 'La cámara dejó de estar disponible. Comprueba si otra aplicación la está usando.';
    case 'NotSupportedError': return 'Este navegador no ofrece acceso a la cámara.';
    case 'CfdCaseError': return `No se pudo cargar DrivAerML. ${error.message}`;
    default: return 'No se pudo iniciar o mantener el seguimiento. Revisa WebGL 2 y vuelve a intentarlo.';
  }
}

function stopStream(attempt) {
  attempt.stream?.getTracks().forEach(track=>track.stop());
  attempt.stream=null;
}

export class CameraSession {
  #attempt=null;

  constructor({getMedia=requestCamera,createTracking,onState}) {
    this.getMedia=getMedia;
    this.createTracking=createTracking;
    this.onState=onState;
  }

  start() {
    if (this.#attempt) return this.#attempt.startup;
    const attempt={abort:new AbortController(),stream:null,tracking:null,running:false,error:null};
    this.#attempt=attempt;
    this.onState('initializing');
    attempt.startup=this.#initialize(attempt);
    return attempt.startup;
  }

  async #initialize(attempt) {
    const {signal}=attempt.abort;
    try {
      attempt.stream=await this.getMedia();
      signal.throwIfAborted();
      for (const track of attempt.stream.getVideoTracks()) {
        track.addEventListener('ended',()=>{
          if (!signal.aborted) void this.stop(new DOMException('Cámara desconectada','NotReadableError'));
        },{signal});
      }
      attempt.tracking=await this.createTracking({
        signal,
        onTracking:found=>{
          if (signal.aborted) return;
          attempt.found=found;
          this.onState(found ? 'found' : 'lost');
        },
        onError:error=>{
          if (!signal.aborted) void this.stop(error);
        },
      });
      signal.throwIfAborted();
      await attempt.tracking.start(attempt.stream);
      signal.throwIfAborted();
      attempt.running=true;
      if (attempt.found===undefined) this.onState('searching');
    } catch (error) {
      if (!signal.aborted) attempt.error=error;
      await this.#dispose(attempt);
    }
  }

  stop(error=null) {
    const attempt=this.#attempt;
    if (!attempt) return Promise.resolve();
    if (attempt.abort.signal.aborted) return attempt.teardown??attempt.startup;
    attempt.error=error;
    attempt.abort.abort();
    stopStream(attempt);
    this.onState('stopping');
    // The browser may still be showing its native permission prompt. A stream
    // returned after cancellation is stopped by #initialize before reuse.
    return attempt.running ? this.#dispose(attempt) : attempt.startup;
  }

  #dispose(attempt) {
    attempt.teardown=(async()=>{
      attempt.abort.abort();
      stopStream(attempt);
      try {
        await attempt.tracking?.dispose();
      } catch (error) {
        attempt.error??=error;
      } finally {
        this.#attempt=null;
        this.onState(attempt.error ? 'error' : 'idle',attempt.error);
      }
    })();
    return attempt.teardown;
  }
}
