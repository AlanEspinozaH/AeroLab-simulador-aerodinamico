# Revisión experimental — 2 de diciembre de 2026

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
