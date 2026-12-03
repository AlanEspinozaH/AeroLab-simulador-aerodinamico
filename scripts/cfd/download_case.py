"""Download and verify only the five pinned inputs for DrivAerML run_1."""
from concurrent.futures import ThreadPoolExecutor
import hashlib
from pathlib import Path
import time
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[2]
DATASET = 'neashton/drivaerml'
REVISION = '5d448b209bf654503c64ce7261c34fa125f46392'
CASE = 'run_1'
BASE = f'https://huggingface.co/datasets/{DATASET}/resolve/{REVISION}'
RAW = ROOT / 'data/raw/drivaerml' / CASE
PUBLIC = ROOT / 'public/cfd/drivaerml' / CASE
WORK = ROOT / 'data/work/drivaerml' / CASE
STL = f'{CASE}/drivaer_1.stl'
SLICE = f'{CASE}/slices/yNormal_p00000.vtp'
INPUTS = {
    STL: (142385186, '411e6651284a26fc94924106b833fd79febc6deba63922c929dd8acfc99720d2'),
    SLICE: (21788863, '2a014d766c6f5ce8435da59177708164cce9fc10c0d8be7af576ce7dfbb736ee'),
    f'{CASE}/geo_parameters_1.csv': (413, 'b1dffcadbccf67228848daebf07a17531a62985ebb59f5097a22aa05a8ae2ea4'),
    f'{CASE}/geo_ref_1.csv': (125, 'ff4439f3d49ae8bedad6f9407c2ae269b01cfcc9496e2189db127b8908da6660'),
    'LICENSE.txt': (20138, '28a9529c7d0bb4dc51f4bf5c116a3d16ef247a052f7591466768ddf563fd1cf5'),
}


def local_path(name):
    return RAW / name.removeprefix(f'{CASE}/')


def sha256(path):
    with path.open('rb') as file:
        return hashlib.file_digest(file, 'sha256').hexdigest()


def verified(path, size, digest):
    return path.is_file() and path.stat().st_size == size and sha256(path) == digest


def download(name):
    path = local_path(name)
    size, digest = INPUTS[name]
    if verified(path, size, digest):
        print(f'Verificado (local) {digest}  {name}', flush=True)
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(path.suffix + '.part')
    for attempt in range(3):
        try:
            query = '?download=true' if attempt == 0 else f'?download=true&retry={time.time_ns()}'
            request = Request(f'{BASE}/{name}{query}', headers={'User-Agent': 'AeroLab-UNI/1 CFD'})
            with urlopen(request, timeout=60) as response, temporary.open('wb') as file:
                total = 0
                for block in iter(lambda: response.read(1024 * 1024), b''):
                    total += len(block)
                    if total > size:
                        raise ValueError(f'Se excedió el tamaño fijado para {name}')
                    file.write(block)
            if not verified(temporary, size, digest):
                raise ValueError(f'Tamaño o SHA-256 incorrecto para {name}')
            temporary.replace(path)
            print(f'Descargado {size} B {digest}  {name}', flush=True)
            return
        except (OSError, ValueError) as error:
            temporary.unlink(missing_ok=True)
            if attempt == 2:
                raise
            print(f'Reintento para {name}: {error}', flush=True)
            time.sleep(attempt + 1)


if __name__ == '__main__':
    with ThreadPoolExecutor(max_workers=3) as pool:
        list(pool.map(download, INPUTS))
