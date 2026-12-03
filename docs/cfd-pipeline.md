# Pipeline científico DrivAerML

El laboratorio usa **DrivAerML `run_1`, Notchback**, revisión `5d448b209bf654503c64ce7261c34fa125f46392`, corte central nominal `Y = 0 m` y `CellData/UMeanTrim`. La velocidad de referencia es **38,889 m/s**. Se consultaron los originales de esa revisión y se conservaron las tres componentes en m/s. [Dataset fijado](https://huggingface.co/datasets/neashton/drivaerml/tree/5d448b209bf654503c64ce7261c34fa125f46392) · [Artículo de Ashton et al.](https://arxiv.org/abs/2408.11969)

Se verificó por SHA-256 la descarga completa de estos cinco archivos. Total **164 194 725 B**.

| Recurso | Bytes | SHA-256 |
| --- | ---: | --- |
| `run_1/drivaer_1.stl` | 142 385 186 | `411e6651284a26fc94924106b833fd79febc6deba63922c929dd8acfc99720d2` |
| `run_1/slices/yNormal_p00000.vtp` | 21 788 863 | `2a014d766c6f5ce8435da59177708164cce9fc10c0d8be7af576ce7dfbb736ee` |
| `run_1/geo_parameters_1.csv` | 413 | `b1dffcadbccf67228848daebf07a17531a62985ebb59f5097a22aa05a8ae2ea4` |
| `run_1/geo_ref_1.csv` | 125 | `ff4439f3d49ae8bedad6f9407c2ae269b01cfcc9496e2189db127b8908da6660` |
| `LICENSE.txt` | 20 138 | `28a9529c7d0bb4dc51f4bf5c116a3d16ef247a052f7591466768ddf563fd1cf5` |

La autoría y la licencia **CC BY-SA 4.0** se incluyen junto a los derivados. Las adaptaciones abarcan proyección, recorte, remuestreo, simplificación y conversión de ejes. [Atribución](../public/cfd/drivaerml/run_1/ATTRIBUTION.md) · [Licencia publicada](https://huggingface.co/datasets/neashton/drivaerml/blob/5d448b209bf654503c64ce7261c34fa125f46392/LICENSE.txt)

## Regeneración

La ejecución se verificó con Python 3.12 en Windows x64, VTK 9.4.2, NumPy 2.2.4 y Matplotlib 3.10.1. Las versiones directas están fijadas en [requirements.txt](../scripts/cfd/requirements.txt). El pipeline usa VTK directamente. El sitio estático y las pruebas npm leen el paquete preparado en `public/`.

**Windows PowerShell**

```powershell
py -3.12 -m venv .venv-cfd
.\.venv-cfd\Scripts\python.exe -m pip install --only-binary=:all: -r scripts/cfd/requirements.txt
.\.venv-cfd\Scripts\python.exe scripts/cfd/download_case.py
.\.venv-cfd\Scripts\python.exe scripts/cfd/preprocess_case.py
.\.venv-cfd\Scripts\python.exe scripts/cfd/validate_case.py
.\.venv-cfd\Scripts\python.exe -m unittest discover -s scripts/cfd -p 'test_*.py' -v
```

**Ubuntu con Python 3.12 y el módulo venv**

```bash
python3.12 -m venv .venv-cfd
.venv-cfd/bin/python -m pip install --only-binary=:all: -r scripts/cfd/requirements.txt
.venv-cfd/bin/python scripts/cfd/download_case.py
.venv-cfd/bin/python scripts/cfd/preprocess_case.py
.venv-cfd/bin/python scripts/cfd/validate_case.py
.venv-cfd/bin/python -m unittest discover -s scripts/cfd -p 'test_*.py' -v
```

`download_case.py` comprueba tamaño e integridad de los archivos en `data/raw/drivaerml/run_1/`. Descarga sólo las entradas ausentes o con integridad incorrecta y limita cada transferencia a su tamaño fijado. `preprocess_case.py` verifica las entradas de nuevo antes de abrirlas. Guarda métricas y diagnóstico en `data/work/drivaerml/run_1/`. Git ignora los originales, las salidas temporales y el entorno virtual. El paquete verificable queda en `public/cfd/drivaerml/run_1/`.

## Registro y método

El marco original usa **X longitudinal, Y transversal, Z vertical**. Al cargar el VTP se mide su desviación y se verifica su escalar normalizado con `norm(UMeanTrim) / 38.889`. El STL se registra por correspondencia física con la malla, el nivel del suelo y la silueta. [Mediciones y diagnóstico](cfd-validation.md)

- Las posiciones pasan a Three.js y glTF como `(X − xMin, Z − verticalMin, −Y)`.
- Los vectores pasan a Three.js como `(Ux, Uz, −Uy)`. La sonda muestra las componentes originales y dibuja sólo la proyección `(Ux, Uz)`. La longitud visual se escala por U∞ y tiene un mínimo para que la dirección en la estela sea visible.
- El GLB se escribe directamente en el marco de escena con Y hacia arriba. Three.js comprueba su caja contra el manifiesto tras la carga.
- Tras medir el pequeño desvío del VTP, se proyectan sus vértices sobre Y = 0 y se triangulan sus polígonos, copiando el ID de celda original. `vtkStaticCellLocator` busca el triángulo que contiene el centro de cada celda. La velocidad corresponde al polígono original.
- Una celda con soporte VTP tiene máscara **1**. Sin soporte, la máscara es **2** cuando las secciones STL cerradas confirman un interior y **0** en los demás casos. El filtro conserva la precedencia del campo publicado frente al contorno. La sonda usa vecino de rejilla constante por celda y la textura usa el filtro `NearestFilter`.

`metadata.json` fija dominio, esquema 1, procedencia, unidades, transformación, política de validez y hashes. `velocity.bin` contiene XYZ intercalado en Float32 little-endian, con X contiguo y la primera fila en el límite inferior Z. `validity.bin` usa un byte por celda en el mismo orden. `validate_case.py` verifica tamaños, hashes, máscara y finitud. La suite JavaScript carga el mismo manifiesto y los binarios reales a través del `CFDFieldProvider` y comprueba el GLB con `GLTFLoader`.

## Demostración

Ejecuta `npm ci` y `npm run dev`. Abre `http://localhost:5173/cfd.html` o entra desde **CFD científico** en la barra superior. Gira el Notchback en **Vista 3D**, cambia a **Corte longitudinal** y consulta el flujo libre y la estela. Ajusta la opacidad u oculta el vehículo para consultar regiones cercanas a la pared. El estado de cada celda y la fuente están en el panel. La leyenda de magnitud tridimensional cubre **0 a 60 m/s** y satura a partir de 60 m/s.

Para repetir la comprobación gráfica, ejecuta `npm run build` y `node scripts/verify-cfd-browser.mjs`. Usa Chrome de escritorio, con la variable `CHROME_PATH` si se instaló fuera de su ubicación habitual en Windows. El script sirve `dist/` en una subruta, prueba las tres entradas y guarda las capturas en `data/work/drivaerml/run_1/browser/`.
