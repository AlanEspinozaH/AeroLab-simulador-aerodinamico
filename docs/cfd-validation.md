# Validación de DrivAerML run_1

Sesión 4 · 3 de diciembre de 2026 · caso Notchback. [Método, hashes y regeneración](cfd-pipeline.md) · [Resultados numéricos completos](cfd-metrics.json)

## Registro espacial

| Malla | X (m) | Y (m) | Z (m) |
| --- | --- | --- | --- |
| STL original | −0,765196 a 3,938480 | −1,010250 a 1,010250 | −0,319641 a 1,195110 |
| VTP original | −40 a 80 | −0,000457656 a 0,000373025 | −0,317597 a 19,682404 |
| STL simplificado, previo a la transformación glTF | −0,765185 a 3,938531 | −1,010469 a 1,010469 | −0,319640 a 1,195123 |

El vehículo mide **4,703676 × 2,020500 × 1,514751 m**. El frente está en el menor X y la parte trasera en el mayor X. Tres lecturas delante del vehículo, en X = −2,917 m, dieron Ux = 37,542, 38,010 y 38,445 m/s a Z = 1,0, 1,8 y 2,8 m. El flujo recorre **+X** en el plano XZ. La escala del STL concuerda con la referencia física del caso, la silueta y el suelo. `geo_ref_1.csv` registra `lRef = 2,972 m` y centro de rotación en Z = −0,3176 m. El suelo del VTP está a Z = −0,317597 m y el punto inferior del STL queda 2,04 mm más abajo. Las mallas se superponen en sus coordenadas publicadas, con la rotación y el origen de presentación compartidos.

El VTP tiene **174 274 vértices** y **169 446 polígonos**. La desviación máxima del plano nominal es **0,458 mm**. Al proyectarlo se obtuvieron 342 691 triángulos asociados a sus polígonos originales. El campo `norm(UMeanTrim) / 38.889` reproduce el escalar `magUMeanNormTrim` con discrepancia absoluta máxima **2,38 × 10⁻⁷**.

![Cobertura del VTP, recorte y registro de la sección STL en el plano longitudinal](cfd-registration.png)

El recorte abarca **X ∈ [−3,117034; 11,464361) m** y **Z ∈ [−0,317597; 3,782132) m**. Incluye media longitud de entrada delante del frente, 1,6 longitudes tras la zaga y 0,55 longitudes sobre el techo. Conserva el plano desde el suelo y permite recorrer el área bajo el vehículo donde el corte ofrece cobertura. El tamaño de celda seleccionado es de unos **22,8 mm** en ambos ejes.

### Sólidos y geometría

Las aristas del STL soldado forman **una región conectada**, con **cero aristas abiertas y cero no manifold**. El corte exacto en Y = 0 produjo 1 781 segmentos, tres lazos cerrados y un componente ambiguo. Las secciones en **Y = ±0,5 mm** produjeron cuatro lazos cerrados por lado y cero componentes ambiguos. Una celda sin soporte VTP se considera sólida cuando ambos cortes confirman un interior por paridad. Los puntos sin soporte ni acuerdo geométrico se conservan como sin datos. En los centros de las tres rejillas hubo cero conflictos entre cobertura VTP e interior confirmado. En la rejilla final hay **106 627 válidas, 8 571 sólidas y 2 sin datos**.

Quadric Decimation redujo **753 234 a 85 000 triángulos (88,72 %)**, con cambio máximo de la caja inferior a **0,22 mm** por extremo de eje. Para 10 000 puntos muestreados por superficie en cada sentido, las distancias al triángulo opuesto dieron RMSE de **0,093 y 0,095 mm**, P95 de **0,205 y 0,204 mm** y máximos muestrales de **0,954 y 1,105 mm**. La malla GLB usa el mismo origen del plano y pesa **1 797 948 B**.

## Remuestreo cuantitativo

La validación usa semilla **407411**. Compara la consulta de rejilla con intersecciones de rayos transversales sobre una triangulación en el XYZ original, mediante `vtkCellLocator`. Cada triángulo conserva el ID de su polígono nativo. Se generan puntos fuera de los centros de rejilla, 24 000 en el recorte global y conjuntos separados de flujo libre, proximidad a la sección STL, región superior, estela, límites nativos de cobertura, suelo y bajos. Los errores vectoriales se calculan sobre puntos válidos en ambos métodos. Las discrepancias de máscara incluyen todos los puntos de cada conjunto.

| Rejilla | RMSE vectorial global (m/s) | RMSE / U∞ | RMSE magnitud (m/s) | P95 vectorial (m/s) | Cobertura válida en muestras globales | Discrepancia de máscara global |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 160 × 45 | 1,222 | 3,14 % | 1,095 | 1,183 | 92,38 % | 0,61 % |
| 320 × 90 | 0,726 | 1,87 % | 0,665 | 0,683 | 92,33 % | 0,26 % |
| **640 × 180** | **0,535** | **1,38 %** | **0,515** | **0,439** | **92,33 %** | **0,15 %** |

Se evaluaron 160, 320 y 640 columnas con una relación de aspecto ajustada al recorte físico. Se eligió 640 × 180 por su menor error en todas las regiones evaluadas y porque sus dos binarios de campo suman 1 497 600 B. Las tres resoluciones cumplieron el presupuesto global provisional del 5 % de U∞.

| Región | RMSE vectorial 160 / 320 / 640 (m/s) | RMSE / U∞ en 640 | P95 en 640 (m/s) | Discrepancia de máscara en 640 |
| --- | ---: | ---: | ---: | ---: |
| Flujo libre | 0,100 / 0,067 / 0,049 | 0,13 % | 0,124 | 0,04 % |
| Próxima a la superficie | 9,661 / 6,151 / 3,950 | 10,16 % | 7,522 | 6,80 % |
| Superior al techo | 0,181 / 0,120 / 0,085 | 0,22 % | 0,231 | 0,00 % |
| Estela | 0,783 / 0,411 / 0,236 | 0,61 % | 0,497 | 0,00 % |
| Límites de cobertura VTP | 8,687 / 6,504 / 3,786 | 9,74 % | 7,879 | 10,30 % |
| Franja junto al suelo | 2,961 / 2,215 / 1,518 | 3,90 % | 3,152 | 0,00 % |
| Bajos | 5,861 / 3,396 / 2,029 | 5,22 % | 3,722 | 2,16 % |

En 640 × 180, los MAE globales de X, Y y Z fueron **0,069; 0,015; 0,032 m/s**, respectivamente, y los RMSE por componente fueron **0,480; 0,077; 0,224 m/s**. La matriz global registró 16 puntos válidos en el VTP clasificados como sólidos por la rejilla y 19 en sentido inverso. [MAE, RMSE, coberturas y matrices por resolución y región](cfd-metrics.json)

El error añadido por serializar Float32 fue **0 m/s** en los centros válidos de las tres resoluciones. El VTP ya almacena las velocidades como Float32. En los puntos de verificación, la diferencia corresponde al remuestreo espacial y a la clasificación cerca de cambios bruscos. El presupuesto global mide el error de adaptación del corte respecto a la simulación publicada. Las capas próximas a paredes y al suelo requieren especial cautela al interpretar una lectura puntual.

## Paquete y verificación del visor

| Recurso | Tamaño |
| --- | ---: |
| `vehicle.glb` | 1 797 948 B |
| `velocity.bin` | 1 382 400 B |
| `validity.bin` | 115 200 B |
| `LICENSE.txt` | 20 138 B |
| `ATTRIBUTION.md` | 958 B |

El [manifiesto](../public/cfd/drivaerml/run_1/metadata.json) conserva los SHA-256 del paquete y de los originales. Python y JavaScript comprobaron los binarios generados. Las pruebas de navegador se ejecutaron con Chrome 158.0.8127.37 sobre WebGL de software, con navegación por la subruta de producción.

Se verificaron el GLB registrado, el corte, la escala, la cámara, el ajuste de opacidad, las consultas en flujo libre y estela y los dos estados inválidos. El túnel conservó la lectura de canal vacío de 4,00 m/s. La entrada experimental AR abrió en reposo y pasó la prueba de importación de MindAR. Las capturas se localizan en `data/work/drivaerml/run_1/browser/`.

El paquete proporciona un caso medio estático y un único plano. Para llevarlo a MindAR en la Sesión 5, hace falta una calibración de metros por ancho del blanco y una comprobación de rendimiento y precisión táctil en un teléfono físico. El proveedor, el marco métrico y el recorte ya están disponibles para esa integración.
