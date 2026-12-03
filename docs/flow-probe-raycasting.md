# AeroLab AR Flow Probe · sonda interactiva

La sonda consulta la velocidad del solver en una posición del corte longitudinal. Se activa desde **Activar sonda** y funciona en **Corte longitudinal** y **Túnel 3D**. El panel de la sonda aparece junto a Adquisición y muestra la fuente, geometría, posición, índices, vector, magnitud, dirección y tiempo físico.

## Arquitectura

| Componente | Responsabilidad |
| --- | --- |
| [`ProbeGesture` y `ProbeController`](../src/probe/probe-controller.js) | Clasifican los eventos del canvas, conservan la posición física seleccionada y consultan `LiveFieldProvider` en cada refresco. |
| [`raycastProbe`](../src/probe/probe-raycast.js) | Convierte la posición CSS a NDC y resuelve la intersección y la oclusión con la cámara y las mallas de `View`. |
| [`ProbeGlyph` y `ProbePanel`](../src/probe/probe-view.js) | Dibujan una sonda reutilizable y presentan los estados y valores devueltos por el proveedor. |
| [`main.js`](../src/main.js) | Conecta la sonda con `refresh()`, el reinicio, los cambios de visualización y la suspensión durante B/C. |

El controlador utiliza `new LiveFieldProvider(() => tunnel)`. Así lee la instancia activa después de un reinicio y el campo del paso que muestra el reloj. La escena usa `View.plane`, `View.camera`, `View.modelGroup` y las mallas del túnel existentes. [Contrato del proveedor](flow-probe-core.md)

## De píxeles a coordenadas físicas

Para el rectángulo CSS `(L, T, w, h)` de `canvas.getBoundingClientRect()` y el evento `(clientX, clientY)`, las coordenadas normalizadas del dispositivo son

```text
xNDC = 2 (clientX − L) / w − 1
yNDC = 1 − 2 (clientY − T) / h
```

El signo de `yNDC` convierte el eje CSS, que crece hacia abajo, al eje gráfico que crece hacia arriba. El cálculo usa el rectángulo vigente del canvas. La resolución del búfer WebGL y `devicePixelRatio` quedan fuera de la conversión.

`Raycaster.setFromCamera()` construye `r(t) = o + t d` para `t ≥ 0`, con dirección unitaria `d`. En perspectiva los rayos parten de la cámara y divergen. En ortográfica los orígenes cambian con el punto de pantalla y los rayos son paralelos. La cámara y las mallas actualizan sus matrices de mundo antes de intersectar. La proyección se mantiene actualizada en `View` al redimensionar o usar los controles de cámara.

`worldToLocal()` aplica la inversa de la matriz de mundo del plano al punto de intersección. Como la geometría rectangular está centrada, se suma `(WIDTH / 2, HEIGHT / 2)` al punto local para obtener `(x, y)` en metros. `LiveFieldProvider` aplica el dominio semiabierto `[0,16) × [0,8)` y conserva sus índices de columna y fila desde cero. Esta transformación corresponde al marco MAC. El corte externo XZ conserva la convención definida en el núcleo matemático. [Malla MAC y unidades](flow-probe-core.md#coordenadas-discretización-y-unidades)

## Gestos y visibilidad

- Se acepta un clic primario o toque individual con un desplazamiento máximo de **6 píxeles CSS** desde el inicio. Se consideran las muestras coalescidas cuando el navegador las expone. Una ida y vuelta que excede el umbral sigue siendo un arrastre. Dos punteros en el canvas, `pointercancel` y `lostpointercapture` invalidan la selección del gesto. Los listeners observan el canvas y dejan que OrbitControls reciba los eventos, incluido el botón derecho.
- **Corte longitudinal.** Se consulta el rectángulo completo y el proveedor identifica las celdas sólidas. El marcador conserva la posición sin dibujar una flecha en un sólido.
- **Túnel 3D.** El plano requiere visibilidad efectiva y opacidad positiva. Se rechaza un clic si el rayo encuentra antes una malla opaca visible del modelo, marco o suelo. Se utiliza el material de la cara, la visibilidad de sus ancestros y los planos cercano y lejano de cámara. Un margen de `10⁻⁷` unidades de escena evita confundir superficies coincidentes con oclusores. Las mallas situadas detrás del plano, los paneles transparentes, los trazadores y el glifo de la sonda quedan fuera de la oclusión de selección.
- **Inspección y comparación B/C.** Las consultas se suspenden y los valores desaparecen del panel. Al volver a un modo disponible, la sonda consulta de nuevo la posición retenida. Un clic ocluido o sin intersección reemplaza la selección por un aviso y limpia los valores anteriores.

La prueba de oclusión usa geometría y propiedades del material. Los recortes del shader, mapas alfa y la mezcla de transparencias no se reproducen en CPU. Por ejemplo, el rectángulo científico existe para el raycaster aunque el shader descarte un fragmento sólido en Túnel 3D. La máscara MAC determina la validez científica después de la selección geométrica. Si se orbita después de seleccionar, el punto permanece fijo y la prueba de profundidad del renderer oculta el glifo donde corresponda. Volver al corte ortográfico permite leer posiciones tapadas por la carrocería.

## Flecha, lectura y tiempo

Un marcador con halo y una `ArrowHelper` son hijos del plano. Se crean al iniciar el controlador y se reutilizan en cada lectura. El glifo se dibuja después del mapa, consulta la profundidad de la escena y no escribe en ella. Esto conserva la oclusión con sólidos opacos y evita competir con el mapa coplanar. Amarillo indica lectura válida, coral indica sólido y gris azulado indica ausencia de datos.

La dirección de la flecha corresponde a `reading.projection`. Su longitud es **0,18 m de escena por cada m/s**, con máximo de **1,65 m** y recorte adicional hasta el borde del corte en la dirección de la flecha. A 4 m/s en el interior se dibujan 0,72 m de escena. La longitud expresa una convención visual. El panel conserva la magnitud física. Una proyección cero muestra solo el marcador y el panel indica dirección indefinida. El ángulo en radianes del núcleo se convierte a grados solo al presentarlo.

`refresh()` consulta la misma posición tras cada avance y actualiza el tiempo de adquisición. Pausar congela el campo y permite seleccionar otra posición. **Un paso** actualiza la lectura en el mismo punto. La órbita, el zoom y el redimensionamiento cambian la proyección del marcador. **Reiniciar**, cambiar geometría o entrada, desactivar la sonda y **Limpiar selección** eliminan la selección. Un error del solver invalida la lectura y ofrece reiniciar.

En el shader, cada texel representa el promedio de las caras MAC en el centro de una celda y se lee por vecino más próximo. El color de velocidad también satura en 16 m/s. La sonda aplica interpolación bilineal a las componentes escalonadas en las coordenadas del clic. En un centro coinciden las componentes. Entre centros y cerca de sólidos pueden diferir, y el color saturado agrupa magnitudes que la sonda todavía distingue.

## Validación de esta sesión

- `npm test` aprobó las comprobaciones históricas y **41 pruebas enumeradas**, incluidas las 23 del núcleo y 18 nuevas de raycasting, gestos, representación y adquisición. No hubo fallos en la suite. [Pruebas nuevas](../tests/probe-raycast.test.js)
- `npm run build` completó la compilación de Vite. En la comprobación inicial se necesitó ejecutar Vite fuera del sandbox por `spawn EPERM` en Windows. El aviso de tamaño de paquete ya estaba presente en la línea base.
- Se sirvió la compilación por HTTP bajo `/AeroLab-simulador-aerodinamico/` y se probó en Chrome sin ventana con WebGL 2 y SwiftShader. La prueba verificó 4,00 m/s en canal vacío, un sólido sin velocidad, el avance de 0,000 a 0,003 s con punto fijo, la estela de C, oclusión por la carrocería, cambios de vista, arrastre, zoom y suspensión durante B/C. En la vista emulada de 390 px se verificaron la pinza, un toque cancelado y un toque de selección posterior. Se inspeccionaron capturas de ambas resoluciones. Chrome emitió cuatro avisos de rendimiento conocidos de `ReadPixels` y la prueba de consola no detectó errores de JavaScript ni de shaders. El rendimiento con GPU y el tacto en dispositivos físicos quedan por medir.

## Demostración académica

1. Ejecutar `npm run dev` y abrir la dirección de Vite en un navegador con WebGL 2. Para probar producción ejecutar `npm run build` y `npm run preview`.
2. Elegir **Canal vacío**, entrada **4 m/s** y **Corte longitudinal**. Pausar, reiniciar, activar la sonda y hacer clic dentro del mapa. Verificar `u = 4.00 m/s`, `v = 0.00 m/s`, magnitud `4.00 m/s`, dirección `0.0°` y una flecha hacia la salida. Explicar el cambio CSS → NDC → rayo → mundo → coordenadas físicas.
3. Seleccionar **Bloque rectangular**. Pulsar dentro de la silueta para mostrar `Celda sólida` sin velocidad. Seleccionar fluido justo antes de la cara frontal y pulsar **Un paso**. Comprobar que cambian el reloj y el campo, y que la posición permanece fija. Comparar el valor local con el color de la celda.
4. Seleccionar **C · Carga alta y deflector** y **Túnel 3D**. Dejar avanzar hasta que se formen estelas y pausar. Hacer clic en el plano detrás de la camioneta para medir en la estela. Arrastrar y acercarse con la rueda, o hacer una pinza en móvil. El punto físico debe persistir. Centrar y pulsar sobre la carrocería donde tapa el plano. Debe aparecer `Punto ocluido` sin valores anteriores.
5. Ocultar el plano, bajar su opacidad a 0 o entrar en **Inspección**. Comprobar `Plano científico no disponible`. Volver al corte, seleccionar aire y abrir **Comparar B y C**. Cerrar la comparación y comprobar que se vuelve a consultar el punto retenido. Pulsar **Limpiar selección** y comprobar que desaparecen el marcador y la lectura.

Esta sesión completa la sonda convencional y permite iniciar la Sesión 3.5 como prueba aislada de importación y ejecución de MindAR con Three.js r180. La combinación directa de MindAR 1.2.5 sigue sujeta al bloqueo documentado. [Auditoría de compatibilidad](ar-flow-probe-audit.md#threejs-y-mindar)
