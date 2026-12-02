# Validación de la primera entrega

Mediciones de desarrollo del 2 de diciembre. Repetir con npm test y guardar el equipo, navegador y resolución de la exposición antes del viernes. Se incluye la salida de Node en mediciones.txt.

| Ensayo | Procedimiento y resultado |
|---|---|
| Canal vacío | 100 pasos, entrada 4 m/s. u=4 en las caras izquierdas de todas las celdas interiores, máximo absoluto de v=0 y divergencia RMS=0. |
| Cilindro | Se ejecutó en Chromium el HTML original. El campo arrancó con entrada horizontal y desarrolló componente vertical. En el adaptado, tras 100 pasos el máximo absoluto de v fue 3.293 m/s. La comparación es cualitativa; los dominios, escalas y estados iniciales difieren. |
| Bloque | El rectángulo de 1.8 por 2 m ocupa 360 celdas. Tras 100 pasos, máxima velocidad normal sobre sus caras=0 m/s. Divergencia RMS en el fluido ≈0.0181 s⁻¹. |
| Máscara y geometría | Se ensayaron puntos interiores de cabina, tablero superior, carga y cuña, y puntos de fluido bajo la cabina. La extrusión consume los mismos vértices. La máscara aproxima el borde con escalones de 0.1 m. La vista en perspectiva se comprobó en Chromium. |
| A/B/C | 528, 1386 y 1422 celdas sólidas. Máximo de velocidad normal en las caras incidentes=0 en los tres casos tras 100 pasos. |
| Diferencia B/C | Entrada 4 m/s, h=0.1 m, 100 pasos de 0.003 s, dominio y leyenda iguales. RMS de la diferencia vectorial en centros fluidos comunes=0.01910 m/s. La diferencia pequeña es una media de dominio; incluye muchas celdas lejos del techo. |
| Estabilidad | u,v,p,m finitos en los seis ensayos. Residual RMS de divergencia menor de 0.1 s⁻¹ en la prueba de 100 pasos con dt adaptativo. No constituye un estudio de convergencia. |
| Reproducibilidad | Dos arranques del bloque con 100 pasos adaptativos dieron arreglos u,v,p,m idénticos elemento por elemento en el mismo entorno. |
| Rendimiento | Chromium sin ventana a 1200×800, render por software. Una lectura breve dio 56 FPS / 29 Hz en bloque y 60 FPS / 30 Hz en C. Cada indicador usa una ventana aproximada de un segundo. El archivo mediciones.txt incluye ms/paso en Node sin render. |
| Navegador | Se sirvió dist por HTTP. Pausa, reinicio a 0.000 s y avance a 0.003 s comprobados. Selección de geometrías, modos y perspectiva sin errores JavaScript o de shaders durante el recorrido. |
| Publicación | Pendientes la URL de Pages del equipo y la visita desde otro equipo a esa URL. La ejecución local, incluso por HTTP, no verifica el despliegue público. |

## Cómo leer los números
El primer bloque de npm test usa un techo de 1/60 s y adapta el paso según el campo. Por ello 100 pasos pueden acabar en tiempos físicos diferentes entre geometrías. El segundo bloque ejecuta el contraste B/C con el techo de 0.003 s de la interfaz y exige que los relojes coincidan. Las cifras de tiempo de CPU dependen de la máquina. El residual de divergencia se calcula en celdas fluidas con diferencias normales entre caras, dividido por h. Una cantidad distinta es la velocidad normal sobre sólido, que se comprueba cara por cara. Las pruebas se refieren a las geometrías dadas y a 4 m/s. Quedan pendientes sensibilidad a resolución y tamaño del dominio y comparación con datos de túnel físico.
