# AeroLab UNI — revisión experimental de fuentes

Esta copia amplía el ZIP original con cuatro geometrías: triángulo, cuña, NACA 0012 (cuerda ilustrativa de 5 m) y deportivo conceptual. Conserva los casos A/B/C y el motor físico original. La vista de corte es ortográfica; la orbital usa perspectiva, un plano semitransparente y un control de visibilidad. El deportivo usa una extrusión del perfil físico y ruedas/ventanas decorativas fuera de z=0. No representa un vehículo comercial exacto.

## Ejecutar esta revisión (no contiene dist)

Requiere Node.js 22.12+ de la serie 22, o Node 24, y acceso al registro npm para instalar dependencias.

```bash
npm ci
npm test
npm run dev
```

Después de verificar en el navegador, generar la compilación con `npm run build`. Desde la raíz del proyecto, ejecutar `python -m http.server 8000 --directory dist` (Ubuntu: `python3`) o `npm run preview`.

## Estado de revisión

Pruebas numéricas ejecutadas con Node 22.16.0: las seis originales y las cuatro nuevas pasan. Se comprobó sintaxis JS de `view.js` y `main.js`. No se pudo instalar Vite/Three.js desde la caché local ni abrir localhost en Chromium por restricciones del entorno; por ello esta copia no contiene una compilación nueva y sus cambios gráficos necesitan una prueba real en el equipo del grupo. Las mediciones y comprobaciones de navegador de `docs/validacion.md` pertenecen a la entrega original, no a esta revisión. Ver `docs/revision.md`.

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
