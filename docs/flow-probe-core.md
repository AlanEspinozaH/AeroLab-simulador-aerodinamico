# AeroLab AR Flow Probe · núcleo matemático

## Arquitectura

El núcleo trabaja con coordenadas físicas y arreglos tipados. Se ejecuta en Node y puede reutilizarse desde la escena convencional o desde una futura vista AR. [Auditoría técnica](ar-flow-probe-audit.md) · [Selección del CFD](cfd-source-selection.md)

| Módulo | Responsabilidad |
| --- | --- |
| [`flow-probe.js`](../src/probe/flow-probe.js) | Contrato `FieldProvider`, estados de consulta, proyección, magnitudes y dirección. |
| [`field-coordinates.js`](../src/probe/field-coordinates.js) | Dominio rectangular, índices, centros y transformación de CFD XZ a escena XY. |
| [`live-field-provider.js`](../src/probe/live-field-provider.js) | Lectura del `Tunnel` activo mediante la máscara y el muestreo MAC existentes. |
| [`cfd-field-provider.js`](../src/probe/cfd-field-provider.js) | Validación y consulta por celda de una captura vectorial en memoria. |

## Contrato de consulta

Ambos proveedores exponen `metadata` y `query(x, vertical)`. `metadata.grid` contiene límites, dimensiones, ancho, alto y pasos de celda. `metadata.source` identifica la procedencia y `metadata.velocityAxes` enumera las componentes disponibles en sus ejes originales. La lectura devuelve esos metadatos junto con `position`, `cell`, `status` y `time`. Los índices de `cell` son `{column, row}` desde cero. `cell` vale `null` fuera del dominio. `time` es el tiempo físico simulado en segundos cuando hay un túnel activo y `null` para una captura CFD.

| Estado | Significado |
| --- | --- |
| `valid` | Hay un vector físico consultable. Incluye `velocity`, `projection`, `magnitude`, `projectedMagnitude` y `angle`. Una velocidad cero es una lectura válida. |
| `solid` | La máscara identifica la celda como sólida. |
| `outside-domain` | La posición está fuera de los límites o alguna coordenada carece de valor numérico finito. |
| `no-data` | La celda pertenece al dominio y carece de cobertura o de velocidad finita, o el túnel activo todavía está ausente. |

Las lecturas inválidas omiten las propiedades de velocidad, magnitud y ángulo. `angle` vale `null` en una lectura válida cuando la proyección es cero. La magnitud usa todas las componentes del modelo, y `velocity.z` vale `null` en MAC porque ese modelo solo tiene dos componentes.

## Coordenadas, discretización y unidades

- **MAC en vivo.** `query(x, vertical)` recibe `(x,y)` en el corte `z=0` del túnel. El dominio es `[0,16) × [0,8)` m, con 160 columnas, 80 filas y 0,1 m por celda. El adaptador valida el punto con `Tunnel.isFluid()` y llama a `Tunnel.velocity()`. Este desplaza el origen una celda fantasma e interpola cada componente en sus propias caras. En un centro de celda, el resultado equivale a los promedios `centerU()` y `centerV()`. La máscara tiene resolución de una celda y la interpolación puede involucrar caras bloqueadas cerca de un sólido. Las unidades son los metros, m/s y segundos de la simulación didáctica 2D. [Túnel](../src/tunnel.js) · [Interpolación MAC](../src/Fluid.js) · [Promedios de caras](../src/field.js)
- **CFD por celda.** `query(x, vertical)` recibe `(X,Z)` con `Y` fijo. El vector conserva `(Uₓ,Uᵧ,U_z)` en m/s. El proveedor devuelve la tupla de la celda consultada. Copia los arreglos al construir la captura para mantener la consistencia entre velocidades y máscara. Los límites y la resolución son propios de cada captura.
- **Índices.** Cada eje acepta el mínimo y excluye el máximo. El índice es `floor((p − mínimo) / paso)`, calculado en doble precisión. Un cociente entero interior selecciona la celda hacia el lado positivo. Primero se valida el dominio y, si el cociente redondea por arriba en una posición admitida, se limita al último índice válido. El centro del índice `i` es `mínimo + (i + 0.5) × paso`. `cellCenter()` rechaza índices fraccionarios, no finitos o fuera de rango.
- **Dirección y magnitudes.** Se usa `Math.hypot` para evaluar `√(u²+v²)` en MAC o `√(Uₓ²+Uᵧ²+U_z²)` en CFD. En CFD la proyección es `(Uₓ,U_z)` y su magnitud es `√(Uₓ²+U_z²)`. En MAC, toda la velocidad pertenece al plano. `atan2(componente vertical, componente horizontal)` mide la dirección desde `+x` hacia el eje vertical positivo, en radianes entre `−π` y `π`. La componente normal puede producir una magnitud total positiva con proyección nula.
- **Transformación CFD a escena.** El punto `(X,Y,Z)` pasa a `(X−xMin, Z−verticalMin, Ycorte−Y)`. La misma rotación lleva `(Uₓ,Uᵧ,U_z)` a `(Uₓ,U_z,−Uᵧ)`. La traslación se aplica a la posición. Los m/s del vector se conservan. Se verificaron la inversión y la orientación con un corte sintético desplazado. [Convención seleccionada en la auditoría](cfd-source-selection.md)

## Formato preliminar de archivos CFD · versión 1

`CFDFieldProvider(metadata, velocity, validity)` recibe metadatos ya interpretados y vistas tipadas. El esquema fija el siguiente formato de intercambio para el procesamiento posterior.

| Archivo | Contenido en la versión 1 |
| --- | --- |
| `metadata.json` | UTF-8. `schemaVersion: 1`, `grid` con `columns`, `rows`, `xMin`, `xMax`, `verticalMin`, `verticalMax`, `coordinateSystem` con `horizontalAxis: "x"`, `verticalAxis: "z"`, `normalAxis: "y"`, `planeOffset` igual a `Ycorte`, `units` con `position: "m"`, `velocity: "m/s"`, y `source`. Pasos y centros se derivan de los límites. |
| `velocity.bin` | Sin encabezado. `3 × columns × rows` valores IEEE 754 binarios de 32 bits, **little-endian**. Orden `Ux, Uy, Uz` intercalado por celda. Tamaño exacto `12 × columns × rows` bytes. |
| `validity.bin` | Sin encabezado. Un `Uint8` por celda, con `0` sin datos, `1` válida y `2` sólida. El payload de velocidad en celdas marcadas `0` o `2` se ignora. Todas las componentes de una celda válida deben ser finitas. |
| `vehicle.glb` | Geometría ya registrada en el marco local de escena que define la misma transformación CFD a escena. El exportador debe preservar metros, ejes y origen comunes. Su lectura corresponde a la capa gráfica. |

La primera fila está junto a `verticalMin`. Dentro de cada fila, `X` varía primero. Para `k = row × columns + column`, la máscara está en el byte `k` y la tupla de velocidades comienza en el byte `12k`. Una captura de 160 × 80 tiene 153 600 bytes de velocidades y 12 800 bytes de máscara. El futuro lector deberá interpretar los `Float32` como little-endian al decodificar el binario, por ejemplo con `DataView.getFloat32(offset, true)`. El núcleo recibe los valores una vez decodificados.

`source` contiene `kind` e `id`. Los fixtures declaran `kind: "synthetic"`. Para `kind: "cfd"`, el proveedor exige `dataset`, `revision`, `caseId`, `geometry`, `slice`, `array`, `association` (`"cell"` o `"point"`), `license` y `resampling`. Se puede incluir `referenceSpeed` positiva en m/s y conservar hashes de los archivos de origen y del paquete derivado. Los identificadores y la revisión permiten rastrear el remuestreo. Para el caso seleccionado se prevé DrivAerML `run_1`, el corte central `yNormal_p00000.vtp` y `UMeanTrim` en `CellData`. Estos datos se documentaron durante la auditoría y aún falta generar el paquete. [Procedencia y licencia del caso](cfd-source-selection.md)

## Ejemplos desde la raíz del proyecto

```js
import {Tunnel} from './src/tunnel.js';
import {LiveFieldProvider} from './src/probe/live-field-provider.js';

let tunnel = new Tunnel('empty', 4);
const live = new LiveFieldProvider(() => tunnel);
const atInlet = live.query(0.05, 0.05);
// valid, cell { column: 0, row: 0 }, velocity { x: 4, y: 0, z: null }
// magnitude 4 m/s, projectedMagnitude 4 m/s, angle 0 rad, time 0 s
tunnel = new Tunnel('empty', 8);
const afterReset = live.query(0.05, 0.05); // magnitude 8 m/s
```

```js
import {CFDFieldProvider} from './src/probe/cfd-field-provider.js';

const metadata = {
  schemaVersion: 1,
  grid: { columns: 2, rows: 1, xMin: -2, xMax: 2, verticalMin: 1, verticalMax: 2 },
  coordinateSystem: { horizontalAxis: 'x', verticalAxis: 'z', normalAxis: 'y', planeOffset: 0 },
  units: { position: 'm', velocity: 'm/s' },
  source: { kind: 'synthetic', id: 'example-two-cells' },
};
const cfd = new CFDFieldProvider(metadata, new Float32Array([3, 12, 4, 0, 0, 0]), new Uint8Array([1, 0]));
const atCenter = cfd.query(-1, 1.5);
// valid, cell { column: 0, row: 0 }, velocity { x: 3, y: 12, z: 4 }
// magnitude 13 m/s, projectedMagnitude 5 m/s, angle ≈ 0.927295218 rad
const uncovered = cfd.query(1, 1.5); // no-data
```

## Verificación y límites

`npm test` terminó con código 0. Las comprobaciones históricas de `test.js` pasaron como un script de aserciones sin total enumerado. El nuevo archivo ejecutó **23 casos**, con 23 aprobados y 0 fallos. `npm run build` terminó con código 0 fuera del sandbox tras un `spawn EPERM` en Windows. Vite emitió el aviso habitual de tamaño del paquete. Esta compilación valida la aplicación existente. Los módulos de la sonda se ejercitan directamente desde Node. [Pruebas de la sonda](../tests/flow-probe.test.js)

| Caso | Esperado | Obtenido |
| --- | --- | --- |
| MAC canal vacío | Rapidez total y proyectada de 4 m/s, dirección 0 rad | 4 m/s, 4 m/s, 0 rad |
| MAC entre centros con caras controladas | `(3,−5)` m/s, norma `√34` m/s, dirección ≈ `−1,0303768265243125` rad | `(2,9999999999999964, −5,0000000000000036)` m/s, `5,830951894845302` m/s, `−1,0303768265243134` rad |
| CFD sintético uniforme `(3,12,4)` | Total 13 m/s, proyección 5 m/s, dirección ≈ `0,9272952180016122` rad | 13 m/s, 5 m/s, `0,9272952180016122` rad |
| CFD sintético normal al corte `(0,−5,0)` | Total 5 m/s, proyección 0 m/s, dirección indefinida | 5 m/s, 0 m/s, `null` |

La sonda subyacente está preparada para conectar el raycasting convencional. La sesión gráfica deberá convertir el toque o clic a NDC, intersectar el plano con la cámara activa y transformar el hit al sistema físico correspondiente. También deberá distinguir clic de arrastre orbital y decidir la política de oclusión. La carga del binario y del GLB, el registro de la geometría real contra el VTP y la medición de error de remuestreo quedan para la fase de datos. El seguimiento AR requiere un artefacto compatible con r180 y pruebas en dispositivo. [Pendientes de integración](ar-flow-probe-audit.md#arquitectura-mínima-propuesta)
