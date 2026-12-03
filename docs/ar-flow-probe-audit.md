# AeroLab AR Flow Probe · auditoría técnica

**3 de diciembre de 2026.** La sonda es viable sobre el corte científico de AeroLab con Three.js r180. La RA por imagen requiere resolver un bloqueo de importación en MindAR 1.2.5. El campo CFD de referencia se puede integrar como un segundo modo de consulta mediante el corte central de DrivAerML `run_1`. [Selección y verificación del CFD](cfd-source-selection.md)

## Línea base del repositorio

- `git status --short --branch` mostró `feature/ar-flow-probe` con árbol limpio y seguimiento de `origin/feature/ar-flow-probe`. `HEAD` y ambas referencias de `feature/experiments` apuntaban a `38e6ef0` (`Mejorar túnel 3D, trazadores y comparación experimental`). `main` y `origin/main` apuntaban a `aafec0f`. Las referencias remotas son las locales de seguimiento.
- El proyecto es estático y usa módulos ES. `package.json` y `package-lock.json` fijan Three.js `0.180.0` y Vite `7.3.1`. `index.html` entra por `./src/main.js`. La documentación actual describe el solver 2.5D, el render y los ensayos B/C. La implementación crea y reemplaza el `Tunnel` al reiniciar o cambiar las condiciones físicas.
- El workflow de Pages usa Node 22, `npm ci`, `npm test`, `npm run build` y publica `dist`. Se activa por push a `main` y por ejecución manual. Vite compila con `--base=./`. Los futuros recursos `.mind`, GLB y campos deben resolver correctamente bajo la subruta de Pages. [Paquete](../package.json) · [Lockfile](../package-lock.json) · [Entrada](../index.html) · [Diseño](diseno.md) · [Workflow](../.github/workflows/pages.yml)

| Verificación ejecutada | Resultado |
| --- | --- |
| `npm test` con Node `24.16.0` y npm `11.13.0` | Salida `0`. Pasaron las pruebas del canal vacío, estabilidad, impermeabilidad, máscara, malla visual, estelas y B/C a igual tiempo físico. |
| `npm run build` con Vite `7.3.1` | Primer intento en sandbox con `spawn EPERM`. El mismo comando fuera del sandbox terminó con salida `0`, 16 módulos y un JS de 552,44 kB (143,37 kB gzip). Vite avisó del tamaño del paquete. |
| Comprobación adicional en Node | En las 11 378 celdas fluidas de C, tras 15 pasos a entrada de 4 m/s, la diferencia máxima por componente entre el muestreo MAC y el centrado por caras fue `5,77 × 10⁻¹⁴ m/s`. Se comprobó también la inversión del raycast sintético sobre un plano con padre rotado, trasladado y escalado, con cámaras perspectiva y ortográfica. |

La verificación adicional fue numérica. Seguimiento del marcador, permisos, comportamiento táctil y rendimiento en teléfonos quedan pendientes de una prueba en dispositivo.

## Campo MAC y coordenadas de la sonda

| Elemento | Contrato actual |
| --- | --- |
| Dominio | `Tunnel` usa `NX=160`, `NY=80`, `H=0.1 m`, `WIDTH=16 m`, `HEIGHT=8 m`. Coordenadas físicas `0 ≤ x < 16`, `0 ≤ y < 8`. `x` apunta hacia la salida, `y` hacia arriba y el plano de la escena es `z=0`. Una unidad de escena corresponde a un metro en el túnel actual. |
| Índices MAC | Para índices interiores de cero `i,j`, `k=(i+1)*f.numY+j+1`, con `f.numY=82`. El centro está en `((i+.5)*H,(j+.5)*H)`. `centerU(f,k)` promedia `u[k]` y `u[k+f.numY]`. `centerV(f,k)` promedia `v[k]` y `v[k+1]`. |
| Consulta continua | `Tunnel.velocity(x,y)` llama a `Fluid.sampleField(x+H,y+H,0/1)`. La celda fantasma desplaza el origen de almacenamiento. Cada componente se interpola bilinealmente en sus propias caras. La función de muestreo recorta coordenadas, por lo que el hit se valida antes de consultarla. |
| Máscara | `Tunnel.isFluid(x,y)` comprueba el dominio y `f.s[k]===1`. `geometry(kind)` e `inside()` definen los polígonos que se rasterizan por centro de celda. Las cuatro componentes normales incidentes en un sólido se ponen a cero. `segmentIsFluid()` recorre las celdas cruzadas y sirve para validar segmentos, como las estelas. |
| Plano y textura | `View` centra `PlaneGeometry(16,8)` en `(8,4,0)`. En local del plano, el dominio físico corresponde a `(local.x+8,local.y+4)`, o a `(uv.x*16,uv.y*8)` para esta malla. `View.update()` escribe `[u centrada,v centrada,1−m,s]` en `4*(j*NX+i)`. El shader consulta el texel y colorea `hypot(u,v)`. |
| Estado | `main.js` posee la instancia de `Tunnel` y controla el paso y el render. Una consulta en vivo debe leer la instancia actual y su `time` físico en el mismo paso. Para comparar un toque repetido, congelar el estado o registrar el tiempo consultado. |

Fuentes en el repositorio [túnel y máscara](../src/tunnel.js) · [interpolación MAC](../src/Fluid.js) · [centrado](../src/field.js) · [plano y cámaras](../src/view.js) · [ciclo de actualización](../src/main.js).

**Elección para el MVP.** La sonda continua debe usar `isFluid()` y luego `velocity()`. La lectura continua puede diferir del color de vecino más próximo entre centros de celdas. Cerca del sólido también intervienen caras bloqueadas en la reconstrucción. Mostrar «sólido» o «sin muestra» cuando corresponda y conservar la precisión de 0,1 m de la máscara como referencia de resolución. Las variantes visuales laterales no participan en la máscara. La presión del solver queda fuera del primer alcance porque es auxiliar de la proyección.

## Three.js y MindAR

El registro npm declara `mind-ar@1.2.5` (MIT, `fb5db87b1e5076ba86dfe82101955da70b629a1c`) con peer `three >=0.136.0`. El módulo ESM publicado `dist/mindar-image-three.prod.js` importa `sRGBEncoding` de `three` y usa `renderer.outputEncoding`. El Three.js instalado reporta r180, exporta `SRGBColorSpace` y carece de `sRGBEncoding`. Por tanto, la combinación directa falla en el enlace del módulo, aunque npm acepte el rango del peer. El import aislado de `sRGBEncoding` terminó con `SyntaxError` y salida `1`, tal como indica la inspección del módulo. El ejemplo oficial usa Three.js r160. [Registro npm](https://registry.npmjs.org/mind-ar/1.2.5) · [Módulo publicado](https://cdn.jsdelivr.net/npm/mind-ar@1.2.5/dist/mindar-image-three.prod.js) · [Guía de MindAR](https://hiukim.github.io/mind-ar-js-doc/installation/) · [Migración de Three.js](https://github.com/mrdoob/three.js/wiki/Migration-Guide#151--152)

**Ruta recomendada después de la auditoría.** Mantener r180 para AeroLab y evaluar un artefacto de seguimiento por imagen con versión fijada y API `outputColorSpace` / `SRGBColorSpace`. El PR de upstream sirve para revisar el cambio de API, sujeto a integrar una versión o artefacto reproducible que pase el build. En un experimento aislado se puede usar la pareja de la documentación, r160 + MindAR 1.2.5, para separar problemas del marcador de problemas de integración. Evitar instancias de objetos Three.js de versiones diferentes en la misma escena. La dependencia nativa `canvas` que declara MindAR también merece una prueba de instalación reproducible en Windows y en el Node 22 de CI. [Cambio propuesto en upstream](https://github.com/hiukim/mind-ar-js/pull/503) · [Problemas de instalación conocidos](https://github.com/hiukim/mind-ar-js/blob/master/KnownIssues.md)

## Arquitectura mínima propuesta

1. **Sonda de escritorio.** En un `PointerEvent`, convertir `clientX/clientY` a NDC usando `getBoundingClientRect()` del canvas visible. Usar `Raycaster.setFromCamera()` con la cámara activa. Intersectar solo el plano de consulta y convertir `hit.point` con `worldToLocal()` antes de pasar a coordenadas físicas. Comprobar explícitamente vista, visibilidad y dominio. En 3D, si un sólido opaco corta primero el rayo, ofrecer consultar ese punto desde el corte ortográfico. Mostrar marcador, vector en el plano, rapidez, coordenadas y fuente. [Raycaster de Three.js](https://threejs.org/docs/#api/en/core/Raycaster)
2. **Separar entrada, consulta y presentación.** La interfaz de consulta puede recibir `{x,y}` en unidades físicas del plano y devolver `fluido`, `sólido` o `fuera/sin datos`, más componentes, unidades, fuente y tiempo cuando exista. El adaptador MAC lee el solver existente. El adaptador CFD lee un caso fijo preprocesado offline con máscara explícita. La vista consume ambos contratos. Cada captura media de CFD conserva sus tres componentes, aunque la flecha dibujada en el plano use solo las dos tangenciales. [Preprocesamiento y metadatos del CFD](cfd-source-selection.md)
3. **Añadir la cámara AR como otra entrada.** Tras validar el módulo compatible, cargar MindAR solo al abrir la vista AR. Usar una imagen objetivo compilada a `.mind` y colgar plano, geometría y sonda del mismo nodo anclado con escala uniforme. Usar la proyección calibrada de la cámara AR y los límites CSS de su canvas. La matriz de mundo vigente permite convertir el toque a coordenadas locales. Cancelar la muestra si se pierde el seguimiento y liberar el flujo de cámara al salir. HTTPS en Pages o `localhost` habilitan la solicitud de cámara con el permiso explícito del navegador. [MindAR](https://hiukim.github.io/mind-ar-js-doc/) · [Especificación de captura multimedia](https://w3c.github.io/mediacapture-main/#dom-mediadevices-getusermedia)

## Riesgos y decisiones pendientes

| Riesgo | Validación o decisión pendiente |
| --- | --- |
| Error de módulo al cargar AR | Elegir y fijar el artefacto compatible con r180. Ejecutar import, build y arranque en Android y iOS. |
| Pose, recorte y permisos de cámara | Elegir imagen con suficientes rasgos visuales y probar tamaño físico, rotación, orientación móvil, pérdida del objetivo y permiso denegado. Conservar acceso a la sonda sin cámara. |
| Ciclo de vida AR | Probar varios ciclos de abrir y cerrar. `stop()` en MindAR 1.2.5 detiene vídeo y seguimiento. El listener `resize` y la gestión de los renderers requieren revisión al decidir cómo montar la vista. [Fuente en v1.2.5](https://github.com/hiukim/mind-ar-js/blob/v1.2.5/src/image-target/three.js) |
| Lecturas erróneas por ejes o escala | Probar un punto y vector conocidos en ambas cámaras, el mismo hito bajo una transformación de anclaje y el sentido de la componente longitudinal. Acordar qué hacer con los clics en oclusión. |
| Diferencias de significado científico | Identificar siempre el solver 2.5D transitorio y el corte CFD medio como fuentes distintas. El campo externo conserva su condición de contorno publicada. La cámara solo registra el blanco visual y el toque. |
| Peso, licencia y fidelidad de publicación | Fijar presupuesto móvil para el GLB y el campo recortado, límite de error de remuestreo y archivos de atribución. Exigir alineación de la malla con el corte antes de publicar. |
