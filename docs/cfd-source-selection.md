# AeroLab AR Flow Probe · selección de la fuente CFD

**3 de diciembre de 2026.** El caso recomendado es **DrivAerML `run_1` (Notchback), corte `yNormal_p00000.vtp` en `Y=0`**. La malla del vehículo y el corte se publican por separado en el mismo caso. El corte contiene las tres componentes de velocidad media. **AhmedML `run_1`, `slice_y0.vtp`**, queda como alternativa más ligera para una primera prueba móvil. [DrivAerML](https://huggingface.co/datasets/neashton/drivaerml) · [AhmedML](https://huggingface.co/datasets/neashton/ahmedml)

## Fastback, DrivAerNet y DrivAerNet++

| Fuente | Geometría y campo vectorial del mismo caso | Acceso y licencia |
| --- | --- | --- |
| DrivAer Fastback original | TUM ofrece geometría CAD/STL. AutoCFD1 Caso 2a ofrece `DrivAer_FastBack.stl` (381 840 196 B), `DrivAer_fastback.step` (77 638 756 B) y mallas de cálculo. Ambos tamaños y la fecha de modificación del 28 de diciembre de 2021 se verificaron mediante HEAD. En esas fuentes no se verificó un corte vectorial numérico descargable del mismo caso con términos de redistribución claros. | El acceso de TUM requiere registro. Los enlaces públicos de AutoCFD1 permiten examinar la geometría, con licencia de redistribución pendiente de confirmación. [Descarga TUM](https://www.epc.ed.tum.de/en/aer/research-groups/automotive/drivaer/download/) · [AutoCFD1](https://autocfd.org/autocfd1/) |
| DrivAerNet original (v1) | Los autores documentan STL combinados y cortes VTK `yNormal` en `Y=0` por diseño Fastback. La documentación es evidencia del formato y la intención del caso. Queda sin verificar una URL pública por caso con el par STL/VTK y el esquema vectorial del corte. | CC BY-NC. El repositorio documenta la versión y registra una solicitud de acceso a los cortes. [Documentación v1](https://github.com/Mohamedelrefaie/DrivAerNet/tree/main/DrivAerNet_v1) · [Solicitud sobre los cortes](https://github.com/Mohamedelrefaie/DrivAerNet/issues/57) |
| DrivAerNet++ oficial | El artículo describe geometría y CFD con velocidad para cada diseño, además de cortes. En el catálogo público verificado no apareció un par STL y corte vectorial con descarga individual. Los archivos públicos de CFD listados son ZIP. El sufijo del ZIP identifica un grupo de publicación, insuficiente para identificar una pareja por diseño. | Harvard Dataverse v1.0 y CC BY-NC 4.0. Como ejemplo Fastback, `F_D_WM_WW_1.zip` de mallas tiene 10 428 001 802 B (ID 10816695) y `F_D_WM_WW_1_part1.zip` de CFD tiene 350 753 969 890 B (ID 10856310). El ZIP homónimo de presión es otro producto. [Artículo](https://arxiv.org/abs/2406.09624) · [Inventario de mallas](https://dataverse.harvard.edu/api/datasets/10593617) · [Inventario CFD](https://dataverse.harvard.edu/api/datasets/10593618) · [Inventario de presión](https://dataverse.harvard.edu/api/datasets/10594530) |

Una publicación derivada ofrece arreglos por muestra del flujo de DrivAerNet++ y descarta CAD y conectividad. Queda sin confirmar una pareja ligera con la geometría exacta para esos arreglos. Una nube dispersa tampoco conserva por sí sola los límites de fluido necesarios para la sonda. [Descripción de la publicación derivada](https://github.com/anthonyzhou-1/cross_domain_cfd#downloading-preprocessed-data)

## DrivAerML `run_1`

La revisión inmutable consultada en Hugging Face es **`5d448b209bf654503c64ce7261c34fa125f46392`**. El inventario del STL y los CSV marca `f26d75e0d3dee10ba0e42829bafd0e0d95ca5acc` como último commit de esos archivos. El artículo `2408.11969v2` describe variantes **Notchback**, simulación de resolución de escalas, datos promediados y cortes extraídos del volumen. `geo_parameters_1.csv` contiene parámetros de morfado. `geo_ref_1.csv` da `lRef=2,972 m`, `aRef=2,223 m²` y centro de rotación `(1,493, 0, −0,3176) m`, útiles para documentar el caso. [Revisión del Hub](https://huggingface.co/datasets/neashton/drivaerml/tree/5d448b209bf654503c64ce7261c34fa125f46392/run_1) · [Artículo, apéndice D](https://arxiv.org/html/2408.11969v2#A4.SS6)

| Archivo | Bytes | Evidencia |
| --- | ---: | --- |
| `run_1/drivaer_1.stl` | 142 385 186 | HTTP `206`, STL ASCII en los rangos inspeccionados. Pendiente comprobar el registro de la malla completa. |
| `run_1/slices/yNormal_p00000.vtp` | 21 788 863 | Nominal `Y=0 m`. Mediana 0 y máximos desvíos del orden de 0,46 mm entre los puntos del corte. Tiene 174 274 puntos y 169 446 polígonos. |
| `run_1/slices/yNormal_m02000.vtp` | 21 446 595 | Nominal `Y=−0,2 m`, corroborado por las coordenadas. Tiene 171 504 puntos y 166 786 polígonos. |
| `run_1/geo_parameters_1.csv` | 413 | Descargado y leído. |
| `run_1/geo_ref_1.csv` | 125 | Descargado y leído. |

En ambos VTP se verificó **`CellData/UMeanTrim`**, `Float32`, tres componentes finitas y una tupla por polígono. `PointData` está vacío. Los dos cortes contienen triángulos y polígonos de más vértices. En el corte central, `||UMeanTrim||/38.889` reprodujo `magUMeanNormTrim` con diferencia absoluta máxima de `2,38 × 10⁻⁷`. Esto confirma la interpretación dimensional en m/s con la entrada de `38,889 m/s` documentada por el artículo. El campo escalar normalizado publicado se escribe `magUMeanNormTrim` en estos archivos. [Inventario de cortes](https://huggingface.co/api/datasets/neashton/drivaerml/tree/5d448b209bf654503c64ce7261c34fa125f46392/run_1/slices) · [Artículo y condiciones CFD](https://arxiv.org/html/2408.11969v2)

**Por qué el corte central.** Pasa por el plano longitudinal de simetría nominal y responde al objetivo de superponer la silueta central y consultar flujo alrededor de la carrocería. El candidato lateral `m02000` aporta una vista a 20 cm del centro. La diferencia de tamaño entre los VTP es de 342 268 B. El corte central original abarca `X=−40…80 m` y `Z≈−0,318…19,68 m`, por lo que el recorte espacial y la simplificación dominan el presupuesto. Los `volume_1.vtu.00.part` y `.01.part` suman 49 052 296 843 B. El VTP contiene lo necesario para esta consulta planar. [Archivos de `run_1`](https://huggingface.co/api/datasets/neashton/drivaerml/tree/5d448b209bf654503c64ce7261c34fa125f46392/run_1)

## AhmedML `run_1`

Revisión **`02688c727cdb8dc8678e28abc6bbbb7e93c5fa15`**. El último commit del STL y el CSV es `29135130ea70a842ad84ae2c90248d2ba70a7a69`. Es una variante del cuerpo simplificado de Ahmed. El artículo define la entrada simulada de `1 m/s`, coherente con la magnitud de los datos leídos. Los ejes son `X` longitudinal, `Y` lateral y `Z` vertical. [Revisión del Hub](https://huggingface.co/datasets/neashton/ahmedml/tree/02688c727cdb8dc8678e28abc6bbbb7e93c5fa15/run_1) · [Artículo de AhmedML](https://arxiv.org/html/2407.20801)

| Archivo | Bytes | Evidencia |
| --- | ---: | --- |
| `run_1/ahmed_1.stl` | 7 497 484 | STL binario, 149 948 triángulos, dimensiones aproximadas 1,188 × 0,370 × 0,253 m. Su ancho está centrado en `Y=0` dentro de la precisión relevante para la sonda. |
| `run_1/slices/slice_y0.vtp` | 11 945 673 | `Y=0` nominal, `abs(Y) ≤ 2,43 μm`, 93 755 puntos y 91 254 polígonos. `PointData/UMean` contiene tres componentes `Float32` finitas por punto. `CellData` está vacío. |
| `run_1/geo_parameters_1.csv` | 283 | CSV leído. Las dimensiones de la geometría concuerdan con las del STL tras convertir milímetros a metros. |

La pareja STL/VTP ocupa cerca de 19,4 MB antes de simplificar. El VTU del caso ocupa 5 621 037 590 B. Este caso resulta adecuado si el presupuesto de transferencia o de memoria hace impráctico el primer prototipo con DrivAerML. [Inventario de cortes](https://huggingface.co/api/datasets/neashton/ahmedml/tree/02688c727cdb8dc8678e28abc6bbbb7e93c5fa15/run_1/slices)

## Licencia, procedencia y reproducción

Se leyeron ambas tarjetas y sus `LICENSE.txt` en las revisiones indicadas. DrivAerML y AhmedML usan **CC BY-SA 4.0**. Si se distribuyen una malla simplificada o un campo adaptado, conservar la atribución, referenciar licencia y procedencia, documentar cambios y aplicar CompartirIgual al material adaptado compartido. DrivAerNet++ usa **CC BY-NC 4.0** en las publicaciones examinadas. [Licencia DrivAerML](https://huggingface.co/datasets/neashton/drivaerml/blob/5d448b209bf654503c64ce7261c34fa125f46392/LICENSE.txt) · [Licencia AhmedML](https://huggingface.co/datasets/neashton/ahmedml/blob/02688c727cdb8dc8678e28abc6bbbb7e93c5fa15/LICENSE.txt) · [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) · [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/)

Se leyeron íntegramente en memoria solo los tres VTP y el STL de AhmedML, además de los CSV y licencias pequeños. El STL de DrivAerML se examinó por rangos de 64 KiB. Los tamaños y SHA-256 se contrastaron con los metadatos del Hub. El hash de la malla completa de DrivAerML se consigna como valor esperado del Hub.

| Recurso | SHA-256 |
| --- | --- |
| DrivAerML `yNormal_p00000.vtp` | `2a014d766c6f5ce8435da59177708164cce9fc10c0d8be7af576ce7dfbb736ee` |
| DrivAerML `yNormal_m02000.vtp` | `a1d6e987f3bed119d2c6203e8396717881a391bc72ce66fb2a4296ffd24fb525` |
| DrivAerML `drivaer_1.stl` (esperado) | `411e6651284a26fc94924106b833fd79febc6deba63922c929dd8acfc99720d2` |
| AhmedML `slice_y0.vtp` | `af21ee2b525a65dfd40a650bcd7aa93cfa9a6dae4b8c7b420c2146da9b8ee51d` |
| AhmedML `ahmed_1.stl` | `3c8a4d3c6959a94b2e2451204d77a0b41e4f5253e3f40926a2ffa461f3d9641f` |

Para reproducir la revisión del corte principal, ejecutar estos comandos en una carpeta temporal. La consulta de inventario descarga metadatos. El segundo comando descarga únicamente el VTP seleccionado.

```powershell
$revision = '5d448b209bf654503c64ce7261c34fa125f46392'
$hub = 'https://huggingface.co'
Invoke-RestMethod "$hub/api/datasets/neashton/drivaerml/tree/$revision/run_1/slices" |
  Where-Object path -match 'yNormal_(p00000|m02000)\.vtp$' |
  Select-Object path, size, @{Name='SHA256'; Expression={$_.lfs.oid}}
curl.exe -fL --max-filesize 23000000 -o yNormal_p00000.vtp "$hub/datasets/neashton/drivaerml/resolve/$revision/run_1/slices/yNormal_p00000.vtp?download=1"
Get-FileHash -Algorithm SHA256 -LiteralPath ./yNormal_p00000.vtp
python -c "import xml.etree.ElementTree as E; p=E.parse('yNormal_p00000.vtp').find('./PolyData/Piece'); print(p.attrib); print([(a.get('Name'),a.get('NumberOfComponents','1')) for a in p.findall('./CellData/DataArray')])"
```

## Arquitectura mínima y criterio de aceptación científica

1. **Preprocesar un caso offline.** Leer STL y VTP de la revisión fijada con VTK o ParaView. Examinar la sección del STL en `Y=0`, contrastarla con el hueco del VTP y cotejar suelo, frente y parte trasera usando coordenadas físicas. Para el caso central, medir el pequeño desvío nominal antes de proyectar a un plano exacto. Aplicar una misma transformación rígida a carrocería y campo. Como convención compatible con AeroLab se propone `(X,Y,Z) → (X−X₀, Z−Z₀, −(Y−Ycorte))` y `(Uₓ,Uᵧ,U_z) → (Uₓ,U_z,−Uᵧ)`. La escala del anclaje AR afecta posiciones y longitudes de presentación. Las lecturas conservan unidades físicas.
2. **Preservar la asociación de los datos.** Durante el remuestreo de DrivAerML, obtener `UMeanTrim` del polígono nativo que contiene la muestra. En AhmedML, interpolar los vectores de sus vértices dentro de la triangulación del polígono. Conservar la validez del fluido desde la conectividad del VTP y el contorno del sólido. Descartar muestras sin cobertura y evitar que un remuestreo o un stencil de interpolación atraviese huecos o la carrocería. Usar valores de referencia extraídos del VTP para comparar área cubierta, componentes y error, especialmente cerca de paredes y en la estela. [Formato VTK XML](https://docs.vtk.org/en/latest/vtk_file_formats/vtkxml_file_format.html)
3. **Servir recursos compactos.** Exportar GLB simplificado y una rejilla de consulta recortada alrededor del coche y su estela, con tres componentes y máscara de validez. Conservar en un manifiesto el caso, revisión, hashes, plano, referencia de velocidad, transformación, resolución, asociación de datos, método de remuestreo y licencia. Probar un presupuesto de descarga y memoria en un dispositivo real antes de fijar resolución y decimación.
4. **Etiquetar la lectura.** Mostrar fuente, coordenadas, unidades y `||Ū||` o `||Ū||/U∞`. Dibujar la flecha con la proyección tangencial y conservar `Uᵧ` como componente normal disponible. La leyenda fija de AeroLab de 0–16 m/s pertenece al solver didáctico. El CFD externo necesita una escala basada en su propia condición de entrada. Usar la cámara únicamente para registrar la posición del toque respecto al plano anclado. El contenido científico de la lectura es una muestra del campo medio publicado en ese plano.

La aprobación de la fuente para producción queda condicionada a verificar el registro entre malla y corte, fijar los errores admisibles de remuestreo, elegir el recorte que muestra la estela y documentar el paquete derivado. Mientras tanto, la sonda MAC puede probarse con el caso de canal vacío del simulador. [Auditoría de integración](ar-flow-probe-audit.md)
