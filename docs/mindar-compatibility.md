# Prueba de concepto de realidad aumentada con MindAR

Sesión 3.5 de AeroLab UNI · 3 de diciembre de 2026 · `feature/ar-flow-probe` · base `8fe5976`.

## Compatibilidad

El artefacto oficial de MindAR 1.2.5 importa `sRGBEncoding` y configura `outputEncoding`. Three.js r180 expone `SRGBColorSpace` y `outputColorSpace`. El import estático original falla antes de inicializar el seguimiento. El requisito `three >=0.136.0` del paquete carece de un límite superior que refleje la ruptura. [Paquete oficial](https://registry.npmjs.org/mind-ar/1.2.5) · [Incidencia #497](https://github.com/hiukim/mind-ar-js/issues/497)

| Alternativa | Resultado |
| --- | --- |
| A. MindAR oficial compatible con r180 | La versión publicada más reciente en npm es 1.2.5. La propuesta #503 de compatibilidad con la gestión de color moderna sigue abierta. [Registro npm](https://registry.npmjs.org/mind-ar) · [Propuesta #503](https://github.com/hiukim/mind-ar-js/pull/503) |
| B. Artefacto reproducible sobre MindAR 1.2.5 | Seleccionada. Conserva el controlador de reconocimiento y la calibración de la cámara del paquete oficial. El parche actualiza las APIs de color y permite que la aplicación gestione la cámara, los eventos y la liberación de recursos. La compilación, la importación en Chrome y el reconocimiento con vídeo se verificaron con Three.js 0.180.0. |
| C. MindAR 1.2.5 con Three.js r160 en una página separada | Alternativa disponible si aparecen problemas bloqueantes en dispositivos. El ejemplo oficial carga Three.js 0.160.0 mediante un mapa de importación. [Instalación oficial](https://hiukim.github.io/mind-ar-js-doc/installation/) · [Ejemplo Three.js](https://hiukim.github.io/mind-ar-js-doc/more-examples/threejs-image/) |

Se usaron MindAR **1.2.5**, Three.js **0.180.0**, Vite **7.3.1**, Node.js **24.16.0** y npm **11.13.0**. Los artefactos de navegador de MindAR provienen del paquete de npm asociado a [la revisión `fb5db87b1e5076ba86fde82101955da70b629a1c`](https://github.com/hiukim/mind-ar-js/tree/fb5db87b1e5076ba86fde82101955da70b629a1c).

Instalar el paquete completo vía npm incorpora `canvas ^2.10.2`, una dependencia nativa. El lockfile de MindAR fija Canvas 2.10.2. Aun permitiendo Canvas 2.11.2, los archivos publicados para Windows x64 llegan al ABI 120. Node 22 usa el ABI 127 y Node 24 usa el 137. En Windows x64 se espera que el instalador recurra a una compilación nativa en esas dos series. La inspección se hizo sobre el paquete y los binarios publicados. La instalación efectiva verificada fue la de AeroLab con su lockfile y Node 24. [Manifiesto de MindAR](https://registry.npmjs.org/mind-ar/1.2.5) · [Binarios de Canvas 2.11.2](https://github.com/Automattic/node-canvas/releases/tag/v2.11.2) · [Registro ABI de Node.js](https://github.com/nodejs/node/blob/main/doc/abi_version_registry.json)

### Instalación y regeneración

```powershell
npm ci
npm test
npm run build
```

El adaptador de navegador y la tarjeta ya están en el repositorio. Para regenerarlos se requiere Python 3.9 o posterior y acceso a npm y GitHub.

```powershell
python scripts/sync-mindar.py
```

El script verifica el SHA-256 `e14a0f6e1bdd85beb757d72354999a967efcaaac2fc9a036ce1852ea2d6c5193` del tarball oficial. Extrae tres módulos y la licencia. Aplica sustituciones comprobadas a los artefactos de Three.js y del controlador, recupera el par de archivos objetivo de la misma revisión y genera los avisos de redistribución con las versiones del lockfile de origen. MindAR se distribuye con MIT. El aviso incluye las licencias de los componentes incorporados, como TensorFlow.js 4.16.0 bajo Apache-2.0. [Licencia de MindAR](https://github.com/hiukim/mind-ar-js/blob/v1.2.5/LICENSE) · [Avisos incluidos](../public/licenses/mindar.txt)

## Entrada web y seguimiento

Vite recibe `index.html` y `ar.html` en `build.rollupOptions.input`. El comando de producción usa `--base=./`. Los recursos se resuelven dentro de la subruta que contiene la página. Ambas entradas comparten la revisión r180 de Three.js. La entrada del túnel funciona de forma independiente. La entrada AR importa el módulo de seguimiento al obtener el permiso de cámara y procesa todos los fotogramas localmente. [Compilación multipágina de Vite](https://vite.dev/guide/build.html#multi-page-app)

El módulo diferido de seguimiento pesa 1 287,92 kB minificados y 342,38 kB con gzip. La compilación advierte sobre los módulos mayores a 500 kB. En la prueba de Chrome, la descarga de seguimiento empezó al conceder el permiso.

El adaptador conserva una escena WebGL, el blanco de índice cero y su ancla. MindAR reconstruye la pose y aplica una transformación que centra la tarjeta y escala sus tres ejes por su ancho. El origen es el centro de la tarjeta. X e Y recorren su plano y Z es normal hacia el cubo. El cubo mide 0,26 anchos de tarjeta, su centro está en Z = 0,15 y su cara frontal está en Z = 0,28. El interruptor **Mostrar ejes XYZ** hace visibles los ejes locales. Las coordenadas son adimensionales y la conversión a metros queda para la fase de calibración.

### Raycasting y recorte

Pointer Events reutiliza la clasificación de clic, arrastre y gesto múltiple de la sonda convencional. El toque se transforma de coordenadas CSS del rectángulo del canvas a NDC. Se actualizan las matrices del ancla y de la cámara calibrada, se intersecta sólo el cubo y se transforma el punto mundial con `anchor.group.worldToLocal`. La selección deja el cubo ámbar y presenta X, Y, Z. La pérdida del target oculta la geometría, borra la lectura e invalida el toque que estaba en progreso.

El vídeo mantiene su relación de aspecto y se recorta de forma centrada dentro del contenedor. El canvas tiene el tamaño CSS del contenedor y MindAR ajusta el campo de visión a ese recorte. `ResizeObserver` atiende los cambios del contenedor y el vídeo informa los cambios de sus dimensiones intrínsecas. El raycast usa coordenadas CSS, que son independientes del tamaño del búfer WebGL.

### Ciclo de vida

El botón de inicio solicita únicamente vídeo y expresa preferencia por la cámara posterior. El controlador también comprueba el contexto seguro, comunica la denegación y la falta de cámara, y coordina los estados de inicialización, búsqueda, detección, pérdida y parada. Una solicitud cancelada puede seguir mostrando el diálogo nativo. Si devuelve el flujo después de la cancelación, la aplicación detiene sus pistas antes de utilizarlo.

La detención por botón, desconexión o `pagehide` cancela los listeners de sesión y el bucle de Three.js. Detiene las pistas, desasocia el vídeo, termina el worker y espera a que salga el procesamiento del fotograma antes de reiniciar el backend TensorFlow. También desconecta el observador y libera la geometría, los materiales, los ejes y el renderer. El reinicio crea una escena nueva después de ese cierre.

## Tarjeta objetivo

MindAR distribuye la tarjeta de ejemplo oficial y su archivo binario juntos. Los archivos locales conservan los bytes de la [carpeta de origen en la revisión fijada](https://github.com/hiukim/mind-ar-js/tree/fb5db87b1e5076ba86fde82101955da70b629a1c/examples/image-tracking/assets/card-example), bajo los términos MIT del repositorio. El fichero contiene el formato de compilación versión 2. La revisión publicada carece de un registro de la versión exacta del compilador que produjo la tarjeta. El lector de MindAR 1.2.5 la cargó y reconoció en Chrome. Para una reproducción exacta, ejecuta el script de sincronización, que recupera el binario oficial en vez de recompilarlo.

| Ruta | Tamaño | SHA-256 |
| --- | ---: | --- |
| `public/targets/target.png` | 61 689 B | `8d54def2c72c6a66e2100c94e98fd97643e396ab6776d5b11e6d8ac00ed753d7` |
| `public/targets/target.mind` | 256 972 B | `85b6ca67a4a9b78556be69f81149abc1e5845bb548e871854e1aaea1be96ab75` |

Con Vite, abre `http://localhost:5173/targets/target.png` en el monitor. La página AR también enlaza al PNG a tamaño completo. En la compilación, la pareja queda en `dist/targets/`.

## Validación

| Prueba | Resultado |
| --- | --- |
| Línea base desde `8fe5976` | 41 pruebas enumeradas aprobadas, aserciones históricas aprobadas y build correcto. |
| Pruebas finales | 51 aprobadas, 0 fallidas, además de las aserciones históricas. Las pruebas de sesión en Node usan cámara y seguimiento simulados. Las pruebas geométricas usan Three.js real, con ancla trasladada, rotada y escalada. |
| Instalación y compilación | `npm ci` pasó sobre una copia aislada con el lockfile existente. Vite compiló las entradas y sus recursos, incluidos el PNG y el archivo `.mind`. |
| Importación bajo subruta | Chrome importó el módulo real de MindAR desde el build de producción bajo `/AeroLab-simulador-aerodinamico/`. |
| Seguimiento en Chrome | Con una captura de vídeo sintética que contiene el PNG publicado, el algoritmo real detectó la tarjeta, la perdió tras retirar la imagen y volvió a detectarla al recuperarla. La petición de `.mind` devolvió HTTP 200. |
| Selección y ciclo de vida en Chrome | El toque seleccionó el cubo y devolvió coordenadas en el ancla. La pérdida durante el gesto limpió la selección. Se verificaron denegación del permiso, detención de las pistas, reinicio, cambio de proporción de pantalla, selección tras redimensionar y cierre al salir de la página. |
| Túnel en Chrome | La sonda del canal vacío devolvió 4,00 m/s. Se observaron cero solicitudes de cámara y cero cargas del módulo MindAR. |

Para repetir la prueba gráfica, instala FFmpeg en el PATH y usa Chrome. En Windows, el script busca Chrome en su ubicación habitual. Para otra instalación, configura `CHROME_PATH` con la ruta del ejecutable.

```powershell
npm run build
node scripts/verify-ar-browser.mjs --smoke
node scripts/verify-ar-browser.mjs
```

La prueba completa genera un archivo Y4M con la tarjeta, un intervalo sin imagen y la tarjeta de nuevo. Chrome 158.0.8127.37 usó ese archivo como entrada de vídeo por `getUserMedia`, con WebGL mediante SwiftShader. Chrome DevTools controla el permiso, los toques y el tamaño de pantalla. La prueba registró avisos de rendimiento al leer píxeles (`ReadPixels`) y pasó las comprobaciones de errores de JavaScript y WebGL. Guarda una captura PNG con el cubo seleccionado y muestra la ruta al terminar. La evidencia verifica el reconocimiento de MindAR bajo entrada controlada. La cámara física, el rendimiento y la estabilidad en dispositivos móviles están pendientes de prueba.

## Prueba manual desde Android

1. Ejecuta `npm ci` y luego `npm run dev -- --host localhost --port 5173 --strictPort` en el equipo de desarrollo.
2. Activa la depuración USB en Android, conecta el teléfono y acepta la autorización de depuración. En Chrome de escritorio, abre `chrome://inspect/#devices` y activa **Discover USB devices**.
3. En **Port forwarding**, añade el puerto de dispositivo `5173` con destino `localhost:5173` y activa **Enable port forwarding**.
4. En Chrome Android, abre `http://localhost:5173/ar.html`. En el monitor, abre `http://localhost:5173/targets/target.png`.
5. Pulsa **Iniciar cámara**, concede el permiso y apunta a la tarjeta. Toca el cubo. Aparta el teléfono y vuelve a apuntar. Prueba ambas orientaciones, detén y reinicia la sesión, y comprueba que el indicador de cámara se apaga al pulsar **Detener cámara** y al salir de la página. [Reenvío local por USB en Chrome DevTools](https://developer.chrome.com/docs/devtools/remote-debugging/local-server/)

Como alternativa, sirve `dist/` en la red local con HTTPS mediante un servidor o proxy del equipo de desarrollo. Usa un nombre de host accesible desde el teléfono y un certificado válido para ese nombre cuya CA ya sea de confianza en Android. Abre `https://<host-de-desarrollo>:<puerto>/ar.html`. Mantén activas las políticas de seguridad del navegador.

## Límites y siguiente decisión

El cubo prueba la cadena cámara, seguimiento, renderizado y raycasting. La orientación física de un teléfono, la luz, el enfoque y los reflejos del monitor pueden afectar la detección. SwiftShader en escritorio tampoco mide la memoria, el calentamiento ni los fotogramas por segundo en móviles. Antes de validar la experiencia en la Sesión 4, prueba el recorrido completo con cámara física en Android y verifica Safari iOS si el proyecto requiere ese navegador.
