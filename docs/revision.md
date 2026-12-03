# Segunda etapa — 2 de diciembre de 2026

La aplicación abre en la camioneta C con cámara orbital. Corte longitudinal e Inspección ofrecen una lectura científica ortográfica y una vista dedicada a la malla, respectivamente. La cámara se puede centrar en cualquiera de las vistas. La cámara de pruebas tiene una plataforma cuadriculada, dirección de flujo señalizada y paredes transparentes que dejan abierto el lado cercano. El mapa en perspectiva tiene opacidad regulable y conserva la oclusión de los sólidos. El shader satura la escala en 16 m/s y la interfaz cuenta las celdas que exceden ese valor.

Se preservaron los perfiles longitudinales de las diez geometrías y el núcleo del solver de Müller. La cota CFL usa máximos independientes para las dos componentes de la velocidad. Las estelas registran posiciones integradas con RK2, se cortan al reinyectar y recorren todas las celdas cruzadas para evitar segmentos a través de sólidos.

## Comparación B/C

Ejecutar `npm test` o seleccionar la entrada y pulsar **Comparar B y C**. Ambos casos usan la misma malla de 160 × 80, dominio de 16 × 8 m, estado inicial uniforme sujeto a sus respectivas máscaras y secuencia de pasos. La región local comprende centros de celda con `4.5 ≤ x < 6.3` m y `2.15 ≤ y < 3.45` m. La diferencia de velocidades usa solo celdas fluidas comunes. La divergencia se calcula sobre el fluido de cada caso.

| Entrada | Tiempo físico | Pasos por caso | RMS vectorial global | RMS vectorial local | Divergencia RMS B / C |
|---|---:|---:|---:|---:|---:|
| 4 m/s | 0,600 s | 200 | 0,0140 m/s | 0,1138 m/s | 0,01265 / 0,01270 s⁻¹ |
| 8 m/s | 0,600 s | 258 | 0,0273 m/s | 0,2199 m/s | 0,03298 / 0,03331 s⁻¹ |

Las dos comparaciones tienen 11 378 celdas fluidas comunes. La diferencia local es mayor que la de dominio en ambos ensayos. Estas son mediciones del campo transitorio del simulador 2.5D. La estimación de fuerzas, turbulencia real y consumo queda fuera del modelo.

## Validación de la sesión

- `npm test` en Node 24.16.0 comprobó canal vacío, campos finitos, divergencia, caras impermeables, extremos de 2 y 8 m/s y reinicio determinista. También comprobó la correspondencia de cada máscara con su polígono, la sección de las mallas mediante rayos en `z = 0`, la liberación de recursos de cada modelo, las estelas y el tiempo común de B/C.
- `npm run build` con Vite 7.3.1 completó la compilación con rutas relativas. El aviso de tamaño del paquete JavaScript ya aparecía en la compilación base.
- Se sirvió `dist` localmente bajo `/AeroLab-simulador-aerodinamico/` y se revisó en Chrome con WebGL 2 y SwiftShader. Se probaron las diez geometrías, pausa, reinicio, avance, órbita, zoom, centrado, visibilidad, opacidad y comparación con cancelación. Se revisaron capturas de escritorio y 390 px de ancho. La aplicación funcionó sin errores de JavaScript o de shaders. El controlador gráfico emitió avisos de rendimiento de `ReadPixels` con y sin captura. Queda por medir el rendimiento con aceleración gráfica en el equipo del aula.

## Segunda sesión

Verificar la fluidez y los controles táctiles en el equipo de exposición. Si se amplía el estudio físico, repetir B/C variando tamaño del dominio y resolución antes de interpretar los cambios de flujo. Quedan pendientes líneas de corriente instantáneas, presión con referencia definida, ajustes geométricos y variante de deflector curvo.

## Revisión anterior — commit `aafec0f`

Cambios: `src/geometry.js`, `src/view.js`, `src/main.js`, `src/style.css`, `index.html`, `test.js`, `README.md`. Se conserva `Fluid.js`, `tunnel.js` y `particles.js` sin cambios.

Nuevas pruebas a 4 m/s y t=0.300 s (100 pasos de 0.003 s):

| Perfil | Celdas sólidas | RMS de divergencia (1/s) | Máx. velocidad normal en caras sólidas (m/s) |
|---|---:|---:|---:|
| Triángulo | 182 | 0.00798087 | 0 |
| Cuña | 362 | 0.00973985 | 0 |
| NACA 0012 | 206 | 0.00264145 | 0 |
| Deportivo conceptual | 479 | 0.00502260 | 0 |

Todos los campos son finitos. No es validación aerodinámica real. Las áreas/alturas de los perfiles no son idénticas, por lo que no permiten aislar forma de tamaño ni establecer un ranking de arrastre.

## Prueba de aceptación gráfica pendiente

1. `npm ci`, `npm test`, `npm run dev`.
2. Seleccionar cada perfil, verificar corte y máscara. Confirmar que las nuevas figuras están visibles.
3. Seleccionar deportivo y C; cambiar a perspectiva, orbitar, alternar el plano y volver a corte. Confirmar que no hay errores en consola ni problemas de profundidad.
4. Cambiar a humo, pausar, reiniciar, avanzar un paso; verificar coherencia del reloj y de los marcadores.
5. `npm run build`, probar dist por HTTP y publicar.

## Mejoras pendientes

Comparación de ensayos a tiempo físico igual, sondas/contornos, trazadores con estelas, presión relativa con referencia definida, deflector curvo bien resuelto, mayor fidelidad visual y análisis de sensibilidad de malla. No inferir Cd ni consumo a partir de este modelo 2D sin viscosidad explícita.

Referencias: https://m-selig.ae.illinois.edu/ads/coord_database.html (perfiles alares); https://threejs.org/examples/webgl_materials_car.html (referencia visual, no se importó el modelo); https://www1.grc.nasa.gov/beginners-guide-to-aeronautics/drag-equation/ (arrastre teórico).
