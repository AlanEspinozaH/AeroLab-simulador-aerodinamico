# AeroLab UNI — túnel de viento 2.5D

AeroLab calcula el flujo en un corte longitudinal de 16 × 8 m con una malla de 160 × 80 celdas. Three.js representa el túnel y los vehículos en perspectiva. Las dimensiones son referenciales y las barandas, ruedas y cristales laterales quedan fuera del corte físico. El modelo permite explorar el campo de velocidades y sus trayectorias. La estimación de arrastre, consumo y flujo transversal queda fuera de su alcance.

## Ejecutar

Requiere Node.js 22.12+ de la serie 22, o Node 24, y acceso al registro npm para instalar dependencias.

```bash
npm ci
npm test
npm run dev
```

Abrir la dirección que imprime Vite en un navegador con WebGL 2. Para revisar la compilación local, ejecutar `npm run build` y `npm run preview`.

## Modalidades

La barra superior permite recorrer las tres páginas. Con Vite en su puerto habitual, abre `http://localhost:5173/`.

| Modalidad | Ruta | Qué puedes consultar |
| --- | --- | --- |
| Túnel didáctico | `/index.html` | Flujo MAC 2.5D, sonda y experimentos B/C. |
| CFD científico | `/cfd.html` | Automóvil DrivAer Notchback y velocidad media publicada en `run_1`, con corte, órbita y sonda XYZ. |
| Realidad aumentada | `/ar.html` | AeroLab AR Flow Probe. Notchback y corte DrivAerML anclados a una tarjeta, con sonda táctil en metros y m/s. |

Para demostrar el laboratorio, abre **CFD científico**, gira la **Vista 3D** y cambia a **Corte longitudinal**. Toca el flujo antes del capó y la estela tras el vehículo. Compara la magnitud 3D con la proyección XZ y consulta la leyenda para distinguir sólido y ausencia de datos. El paquete derivado se sirve desde `public/cfd/drivaerml/run_1/`. [Pipeline reproducible](docs/cfd-pipeline.md) · [Validación científica](docs/cfd-validation.md)

## Ensayo de exposición

1. Abrir la camioneta C en **Túnel 3D**, orbitar y ajustar la opacidad del plano. Usar **Inspección** para acercarse al vehículo y **Centrar** para restaurar la cámara.
2. Pasar a **Corte longitudinal** y alternar magnitud de velocidad, humo y máscara. La escala fija se satura en 16 m/s. Las estelas muestran posiciones anteriores de trazadores integrados con RK2 sobre el campo cambiante.
3. Elegir **Canal vacío** para observar flujo uniforme. Pausar, reiniciar y avanzar un paso para distinguir el reloj físico de los FPS y de la frecuencia de actualización.
4. Elegir la velocidad de entrada y pulsar **Comparar B y C**. Se generan dos mapas a 0,600 s físicos con la misma escala. La diferencia RMS compara el campo vectorial. La divergencia RMS mide el residual numérico de continuidad.

[Diseño técnico](docs/diseno.md) · [Pruebas y mediciones de la sesión](docs/revision.md) · [Validación histórica](docs/validacion.md)

## Sonda aerodinámica

Marca **Activar sonda** en **Corte longitudinal** o **Túnel 3D** y haz clic o toca el plano. La flecha indica la dirección de la velocidad proyectada. El panel muestra la posición, las componentes `u` y `v` en m/s y el tiempo de la lectura. Puedes pausar y pulsar **Un paso** sin perder el punto. Si la carrocería tapa el plano, usa el corte longitudinal. [Guía de la sonda y demostración](docs/flow-probe-raycasting.md)

## AeroLab AR Flow Probe

Con Vite en ejecución, abre `http://localhost:5173/ar.html` y muestra `http://localhost:5173/targets/card.html` en otro monitor. Pulsa **Iniciar cámara**, apunta a la tarjeta y toca el corte para consultar X, Y, Z y la velocidad media de DrivAerML. Oculta la carrocería para acceder a un punto ocluido. La cámara requiere HTTPS o localhost. [Guía y prueba desde Android por USB](docs/ar-cfd-integration.md)

---

## Documentación de la entrega original (referencia histórica)

# AeroLab UNI
Laboratorio de Computación Gráfica · PC4 · diciembre de 2026

## Primera ejecución
Descomprimir el ZIP. Abrir una terminal dentro de AeroLab-UNI. Para usar la edición compilada con Python instalado en Windows:

    python -m http.server 8000 --directory dist

En Ubuntu usar python3 en ese comando. Abrir http://localhost:8000 en un navegador con WebGL 2. La demo compilada incluye Three.js y funciona desde el servidor local sin Internet.

Para desarrollar, usar Node.js 22.12 o posterior de la serie 22, o Node 24. Desde la carpeta que contiene package.json:

    npm ci
    npm test
    npm run dev

Abrir la dirección que imprime Vite. Para reproducir el despliegue:

    npm run build
    npm run preview

## Ensayo guiado
1. En Geometría seleccionar Canal vacío. En velocidad se obtiene un color uniforme. Cambiar a humo para ver avanzar las bandas inyectadas y los marcadores.
2. Seleccionar Bloque rectangular. Pausar, reiniciar y pulsar Un paso. La cara frontal interrumpe el paso y aparecen componentes verticales. El color gris marca las celdas sólidas. Con el cilindro se puede comparar el desvío por arriba y abajo.
3. Seleccionar A y cambiar la cámara a Perspectiva 3D. Las ruedas y las barandas quedan fuera del corte central. El pequeño tablero transversal superior sí lo atraviesa. Volver a Corte longitudinal para leer el campo sin oclusión.
4. Comparar A y B con la misma entrada. Para aislar el efecto del deflector, comparar B y C. Pausar antes de cambiar geometría, reiniciar y avanzar el mismo número de pasos controlando el reloj. El test automatiza B/C hasta 0.300 s. Los colores extremos se saturan a partir de 16 m/s.
5. Diferenciar el humo continuo, que se difunde numéricamente, de los puntos que el motor transporta. Los puntos indican posiciones instantáneas de marcadores. Unir posiciones sucesivas de un mismo marcador daría su trayectoria. Una línea de corriente integra direcciones de un solo campo congelado.

## Publicación del equipo
Copiar el contenido de AeroLab-UNI a la raíz de un repositorio del equipo. Incluir .github/workflows/pages.yml, package-lock.json y las fuentes. En Settings → Pages → Build and deployment elegir GitHub Actions. Un push a main ejecuta las pruebas, compila y publica dist. También se puede ejecutar el flujo manualmente. Si la rama tiene otro nombre, ajustar el filtro en pages.yml. Abrir la URL devuelta por el trabajo publicar desde un segundo equipo, probar C y verificar el cambio de modo antes de grabar la exposición final.

## Recorrido por las fuentes
- src/Fluid.js conserva el núcleo MAC de Müller y su licencia.
- src/tunnel.js establece unidades, flujo inicial, máscara y orden temporal de la adaptación.
- src/geometry.js define polígonos comunes al corte y las extrusiones.
- src/view.js contiene los dos shaders GLSL, la textura científica, los sólidos, luces y cámara.
- src/particles.js integra marcadores pasivos deterministas.
- src/main.js separa el reloj de física, la interacción y el render.
- test.js ejecuta los experimentos sin navegador.
- docs/diseno.md explica el modelo, contratos, límites y reparto de trabajo. docs/validacion.md contiene mediciones.
