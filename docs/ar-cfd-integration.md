# AeroLab AR Flow Probe

Sesión 5 · `feature/ar-flow-probe` · base `7bc11da`.

AeroLab muestra el Notchback de DrivAerML `run_1` y su corte longitudinal sobre el blanco oficial de MindAR. La barra superior permite recorrer `index.html`, `cfd.html` y `ar.html`. El caso contiene una velocidad media precalculada `UMeanTrim` de celda en el plano nominal Y = 0 m. La leyenda usa la magnitud 3D, de 0 a 60 m/s con saturación, y la referencia es 38,889 m/s. La página lee esas propiedades del manifiesto al iniciar la sesión.

Los archivos derivados conservan la rejilla 640 × 180, la malla de 85 000 triángulos y la revisión `5d448b209bf654503c64ce7261c34fa125f46392`. El campo representa la simulación media publicada en ese plano. El estudio de discretización y sus límites cerca de la superficie y en los límites de cobertura están documentados junto con la atribución CC BY-SA 4.0. [Manifiesto y hashes](../public/cfd/drivaerml/run_1/metadata.json) · [Validación científica](cfd-validation.md) · [Atribución del caso](../public/cfd/drivaerml/run_1/ATTRIBUTION.md)

## Contenido compartido y sesiones

- `cfd-scene-content.js` carga con `loadCfdCase`, comprueba el registro del GLB con `GLTFLoader` y crea una raíz métrica. Esta raíz contiene vehículo, plano, textura, marcador y flecha. La textura se genera una vez con `fieldPixels`, usa vecino más cercano y conserva la máscara. `cfd-readout.js` comparte leyenda y formato de lectura.
- `CfdView` monta la raíz en su escena con cámaras orbital y ortográfica. En AR, MindAR 1.2.5 parcheado aporta la cámara calibrada y el renderer transparente a Three.js r180. El fondo visible es el vídeo local y el contenido científico es hijo del único `anchor.group`. [Compatibilidad de MindAR](mindar-compatibility.md)
- `CameraSession` solicita sólo vídeo con preferencia por la cámara posterior. El import de seguimiento y la carga del caso empiezan tras obtener el flujo. La señal de la sesión alcanza la descarga del manifiesto, los binarios, el GLB y el objetivo. Si el parseo del GLB termina después de cancelar, se liberan sus recursos antes de montar una escena.
- La detención y `pagehide` cierran las pistas, quitan los listeners de sesión, desconectan el observador, detienen ambos bucles y terminan el worker. La raíz científica libera sus geometrías, materiales y texturas. MindAR espera a que salga el procesamiento anterior antes de reiniciar TensorFlow.

## Registro sobre la tarjeta

El plano y el GLB comparten el marco de escena métrico. X es longitudinal, Y transversal y Z vertical en el CFD. La conversión de posiciones es `(X − xMin, Z − verticalMin, planeOffset − Y)`. Los vectores permanecen en los ejes originales para la lectura. El GLB ya incorpora el cambio de ejes, la escala en metros y el origen del recorte.

`ar-presentation.js` crea un único grupo entre el ancla de MindAR y la raíz científica. Para un punto de escena en metros se aplica primero la escala uniforme `1.5 / grid.width` (aprox. 0,10287 anchos de tarjeta por metro), luego una rotación de **+60°** alrededor de X y por último la traslación. Esta última centra la proyección del plano sobre la tarjeta y eleva la envolvente inferior un mínimo de **0,025 anchos de tarjeta** sobre su superficie, calculado con la caja del GLB y el plano. La altura científica gira hacia la normal positiva del blanco. `AR_PRESENTATION` permite ajustar los anchos objetivo, el ángulo y la holgura como parámetros visuales. El tamaño físico de la maqueta dependerá del ancho real de la tarjeta. Las consultas conservan sus coordenadas en metros del caso.

## Raycasting y estados

El gesto distingue toques de arrastres, multitáctil y cancelaciones. Se comprueba la región visible y el rectángulo CSS real del canvas para pasar a NDC con la cámara calibrada. `raycastProbe` actualiza las matrices, intersecta el plano y compara la distancia con las superficies opacas de la carrocería. `plane.worldToLocal` invierte en una sola operación la pose del ancla, la escala y la inclinación. A las coordenadas locales centradas del plano se suma el centro del recorte en XZ antes de llamar a `CFDFieldProvider.query(x, z)`.

La lectura muestra la celda, X/Y/Z y Ux/Uy/Uz, la norma 3D, la norma XZ y el ángulo `atan2(Uz, Ux)`. La flecha usa sólo la proyección XZ y su longitud tiene una escala de presentación. Una lectura de velocidad nula sigue siendo válida. Con proyección nula aparece el marcador y la dirección queda indefinida. La sonda distingue sólido, sin datos, fuera del recorte y punto ocluido.

Ocultar el plano o dejarlo con opacidad cero impide consultar. Ocultar la carrocería elimina la oclusión. La pérdida del blanco oculta la escena científica, vacía la lectura y reinicia la clasificación del toque en curso. Al recuperarlo se exige un toque nuevo. El vídeo se recorta conservando su proporción. El observador de tamaño y el evento `resize` del vídeo permiten actualizar la cámara y el canvas al girar la pantalla.

## Prueba manual

En Windows, abre una terminal en la raíz y ejecuta:

```powershell
npm ci
npm run dev -- --host localhost --port 5173 --strictPort
```

En otro monitor, abre `http://localhost:5173/targets/card.html`. Esa página muestra los píxeles del PNG oficial en horizontal para mantener la orientación del blanco, cuyo EXIF indica un giro. En `http://localhost:5173/ar.html`, pulsa **Iniciar cámara** y apunta a la imagen. Si los extremos del campo quedan recortados, aléjate hasta que entre todo el plano en la vista. Toca delante del capó y detrás de la zaga. Prueba **Mostrar carrocería**, **Mostrar plano** y el control de opacidad. Aparta la cámara hasta que se vacíe la lectura, recupera el blanco y toca el plano de nuevo. Detén la cámara y confirma que su indicador se apaga.

En Android, activa depuración USB, conecta el teléfono y acepta la autorización. En el Chrome de escritorio abre `chrome://inspect/#devices`, activa **Discover USB devices** y en **Port forwarding** reenvía el puerto del dispositivo `5173` hacia `localhost:5173`. Abre `http://localhost:5173/ar.html` en Chrome Android. Como alternativa, sirve el build por HTTPS local con un certificado de confianza en el teléfono. Prueba orientación vertical y horizontal, luz variable, precisión de los toques, rendimiento y reinicio. [Configuración de reenvío USB y HTTPS](mindar-compatibility.md#prueba-manual-desde-android)

## Pruebas reproducibles

```powershell
npm test
npm run build
node scripts/verify-ar-browser.mjs --smoke
node scripts/verify-cfd-browser.mjs
node scripts/verify-ar-browser.mjs
```

Las 63 pruebas JavaScript incluyen sesiones de cámara simuladas, raycasting geométrico desde distintas poses, consultas con el paquete real y liberación de recursos al cancelar la descarga o el parseo. Los scripts de navegador usan Chrome local, que se puede indicar por `CHROME_PATH`, y la prueba completa de AR requiere FFmpeg en el PATH.

La prueba de AR sirve el build bajo una subruta y alimenta `getUserMedia` con un vídeo Y4M que contiene la tarjeta oficial, un tramo en blanco y la tarjeta de nuevo. MindAR ejecuta el algoritmo real sobre ese vídeo. Chrome automatiza permisos, toques y tamaños de pantalla. La prueba lee las matrices empleadas al dibujar el plano para proyectar puntos de prueba y contrasta la velocidad y las componentes de la celda seleccionada con el proveedor real. Las capturas quedan en `data/work/drivaerml/run_1/ar-browser/`.

En la pasada final, Chrome 158.0.8127.37 verificó la denegación de permiso, el cierre mientras se descargaba `velocity.bin`, la oclusión, el bloqueo con el campo oculto o a opacidad cero, la pérdida y recuperación de la tarjeta durante un gesto, el reinicio y la liberación de las pistas al salir. Se comprobó también la tarjeta horizontal para el monitor, el canal vacío del túnel a 4,00 m/s y el pase independiente del visor CFD.

| Lectura en el vídeo de prueba | Posición XYZ (m) | Celda (columna, fila) | Magnitud 3D | Proyección XZ |
| --- | --- | --- | ---: | ---: |
| Flujo libre | −1,656 · 0,000 · 2,405 | 64, 119 | 38,39 m/s | 38,39 m/s |
| Estela | 4,233 · 0,000 · 0,214 | 322, 23 | 8,05 m/s | 5,90 m/s |

La entrada de vídeo es sintética y los cambios de orientación corresponden a tamaños emulados en Chrome. La pasada final midió aproximadamente **15 Hz** de `requestAnimationFrame` con SwiftShader y registró avisos de rendimiento de `ReadPixels`. Queda pendiente la comprobación de cámara, rendimiento y precisión táctil en un Android físico.
