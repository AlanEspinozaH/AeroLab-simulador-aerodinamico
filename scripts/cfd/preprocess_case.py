"""Build a compact registered DrivAerML slice and vehicle from verified raw files."""
from contextlib import contextmanager
import json
from pathlib import Path
import shutil
from uuid import uuid4

import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib.collections import LineCollection, PolyCollection
from matplotlib.colors import ListedColormap
from matplotlib.patches import Rectangle
import numpy as np
import vtk
from vtk.util.numpy_support import numpy_to_vtk, vtk_to_numpy

from case_geometry import (confirmed_interior, connectivity, decimate, read_mesh, section, surface_distance,
                           surface_topology, vertices, write_glb)
from download_case import CASE, DATASET, INPUTS, PUBLIC, REVISION, SLICE, STL, WORK, local_path, sha256, verified
from validate_case import ARRAY, REFERENCE_SPEED, SEED, metrics, native_ids, reference_samples, validate_package

COLS = (160, 320, 640)
DISPLAY_MAX = 60
TRIANGLE_TARGET = 85000
SECTION_CHECK = .0005


def project_cut(mesh):
    flat = vtk.vtkPolyData()
    flat.DeepCopy(mesh)
    points = vertices(mesh).astype('float64')
    points[:, 1] = 0
    vtk_points = vtk.vtkPoints()
    vtk_points.SetData(numpy_to_vtk(points, deep=True))
    flat.SetPoints(vtk_points)
    ids = numpy_to_vtk(np.arange(mesh.GetNumberOfCells(), dtype=np.int64), deep=True)
    ids.SetName('native_cell')
    flat.GetCellData().AddArray(ids)
    triangles = vtk.vtkTriangleFilter()
    triangles.SetInputData(flat)
    triangles.PassLinesOff()
    triangles.PassVertsOff()
    triangles.Update()
    return triangles.GetOutput()


def grid_points(bounds, columns, rows):
    x0, x1, z0, z1 = bounds
    x = x0+(np.arange(columns)+.5)*(x1-x0)/columns
    z = z0+(np.arange(rows)+.5)*(z1-z0)/rows
    xx, zz = np.meshgrid(x, z)
    return np.column_stack((xx.ravel(), zz.ravel()))


def sample_grid(locator, cell_ids, vectors, bounds, columns, rows, sections):
    points = grid_points(bounds, columns, rows)
    ids = np.fromiter((locator.FindCell((x, 0., z)) for x, z in points), 'int64', count=len(points))
    supported = ids >= 0
    solids = confirmed_interior(points, sections)
    mask = np.where(supported, 1, np.where(solids, 2, 0)).astype('u1')
    raw = vectors[cell_ids[ids[supported]]]
    field = np.zeros((len(points), 3), dtype='<f4')
    field[supported] = raw
    return (field.reshape(rows, columns, 3), mask.reshape(rows, columns),
            float(abs(field[supported].astype('float64')-raw).max()), int((solids & supported).sum()))


def diagnostic(path, native, margins, edges, sections, bounds, mask):
    x0, x1, z0, z1 = bounds
    bx0, bx1, bz0, bz1 = margins
    fig, axes = plt.subplots(2, 1, figsize=(12, 7), layout='constrained')
    offsets, ids = connectivity(native.GetPolys())
    coords = vertices(native)[:, [0, 2]]
    polygons = [coords[ids[a:b]] for a, b in zip(offsets[:-1], offsets[1:])]
    for ax in axes:
        ax.set_aspect('equal')
        ax.set(xlabel='X longitudinal (m)', ylabel='Z vertical (m)')
    axes[0].add_collection(PolyCollection(polygons, facecolors='#a7d9e7', edgecolors='none'))
    axes[0].add_patch(Rectangle((x0, z0), x1-x0, z1-z0, fill=False, ec='#af3c11', lw=1.6, label='Recorte'))
    axes[0].set(xlim=(bx0, bx1), ylim=(bz0-.55, bz1+.55), title='Cobertura nativa del VTP y recorte')
    axes[0].legend(loc='upper right')
    axes[1].add_collection(PolyCollection(polygons, facecolors='#a7d9e7', edgecolors='none', label='Cobertura VTP'))
    solid = np.ma.masked_where(mask != 2, mask)
    axes[1].imshow(solid, origin='lower', extent=(x0, x1, z0, z1),
                   cmap=ListedColormap(['#f8c77d']), interpolation='nearest', alpha=.92)
    axes[1].add_collection(LineCollection(edges, color='#596778', lw=.65, label='Sección STL'))
    for i, loop in enumerate(sections[0]):
        axes[1].plot(*loop.T, color='#a34018', lw=1, label='Lazos de verificación' if i == 0 else None)
    axes[1].set(xlim=(x0, x1), ylim=(z0, z1), title='Registro en Y = 0 m y sólidos retenidos')
    axes[1].legend(loc='upper right')
    fig.savefig(path, dpi=140)
    plt.close(fig)


@contextmanager
def publishing_directory():
    # Use inherited Windows ACLs so staged files stay readable when renamed.
    directory = WORK / f'publish-{uuid4().hex}'
    directory.mkdir()
    try:
        yield directory
    finally:
        for file in directory.iterdir():
            file.unlink()
        directory.rmdir()


def main():
    for name, (size, digest) in INPUTS.items():
        if not verified(local_path(name), size, digest):
            raise ValueError(f'Primero verifica {name} con download_case.py')
    WORK.mkdir(parents=True, exist_ok=True)
    PUBLIC.parent.mkdir(parents=True, exist_ok=True)
    vehicle = read_mesh(vtk.vtkSTLReader, local_path(STL))
    native = read_mesh(vtk.vtkXMLPolyDataReader, local_path(SLICE))
    if native.GetNumberOfCells() != native.GetNumberOfPolys():
        raise ValueError('Se esperaba un VTP compuesto exclusivamente de polígonos')
    vectors = vtk_to_numpy(native.GetCellData().GetArray(ARRAY))
    if vectors.shape != (native.GetNumberOfCells(), 3) or not np.isfinite(vectors).all():
        raise ValueError('CellData no contiene tres componentes finitas por polígono')
    if max(abs(vertices(native)[:, 1])) > .0005:
        raise ValueError('La desviación del VTP supera los 0,5 mm del corte central verificado')
    normalized = vtk_to_numpy(native.GetCellData().GetArray('magUMeanNormTrim'))
    norm_error = float(np.max(abs(np.linalg.norm(vectors, axis=1)/REFERENCE_SPEED-normalized)))
    if norm_error > 1e-5:
        raise ValueError('Las unidades de velocidad no concuerdan con el escalar publicado')
    body = vehicle.GetBounds()
    raw_bounds = native.GetBounds()
    front, rear, left, right, bottom, roof = body
    length = rear-front
    if not 4 < length < 6 or not 1.5 < right-left < 2.5 or abs(bottom-raw_bounds[4]) > .01:
        raise ValueError('El registro o las unidades del STL requieren una revisión')
    bounds = (max(raw_bounds[0], front-.5*length), min(raw_bounds[1], rear+1.6*length),
              raw_bounds[4], min(raw_bounds[5], roof+.55*length))
    x0, x1, z0, z1 = bounds
    inflow = np.array([[x0+.2, 1.], [x0+.2, 1.8], [x0+.2, 2.8]])
    inflow_ids = native_ids(native, inflow)
    if np.any(inflow_ids < 0) or not np.all(vectors[inflow_ids, 0] > .6*REFERENCE_SPEED):
        raise ValueError('La velocidad media de entrada no confirma el sentido +X')
    edges, loops, rejected = section(vehicle)
    topology = surface_topology(vehicle)
    sections = [loops]
    offsets = [0.]
    side_info = []
    if rejected and topology['boundaryEdges'] == 0 and topology['nonManifoldEdges'] == 0:
        sides = [section(vehicle, offset) for offset in (-SECTION_CHECK, SECTION_CHECK)]
        side_info = [{'offsetM': offset, 'loops': len(loops_at_side), 'ambiguous': ambiguous}
                     for offset, (_, loops_at_side, ambiguous) in zip((-SECTION_CHECK, SECTION_CHECK), sides)]
        if all(loops_at_side and not ambiguous for _, loops_at_side, ambiguous in sides):
            sections = [loops_at_side for _, loops_at_side, _ in sides]
            offsets = [-SECTION_CHECK, SECTION_CHECK]
    print(f'STL {body}; VTP {raw_bounds}; corte {len(loops)} lazos, {rejected} componentes ambiguos', flush=True)
    projected = project_cut(native)
    cell_ids = vtk_to_numpy(projected.GetCellData().GetArray('native_cell'))
    locator = vtk.vtkStaticCellLocator()
    locator.SetDataSet(projected)
    locator.BuildLocator()
    samples = reference_samples(native, vectors, bounds, body, edges, sections)
    resolutions = []
    fields = {}
    for columns in COLS:
        rows = round(columns*(z1-z0)/(x1-x0))
        field, mask, float_error, overlaps = sample_grid(locator, cell_ids, vectors, bounds, columns, rows, sections)
        regional = {key: metrics(*test, bounds, field, mask) for key, test in samples.items()}
        result = {'columns': columns, 'rows': rows, 'regionMetrics': regional,
                  'maskCellCounts': np.bincount(mask.ravel(), minlength=3).tolist(),
                  'projectedFluidInsideClosedLoops': overlaps, 'maxFloat32ExportError': float_error}
        resolutions.append(result)
        fields[columns] = field, mask
        print(f'{columns}x{rows}: RMSE global {regional["global"].get("vectorRmse", np.nan):.3f} m/s', flush=True)
    # Prefer the finest tested lattice within a 2 MB field budget. Validation
    # reports excursions over the provisional 5% engineering threshold.
    selected = max((row for row in resolutions if row['columns']*row['rows']*13 <= 2_000_000),
                   key=lambda row: row['columns'])
    field, mask = fields[selected['columns']]
    simple = decimate(vehicle, TRIANGLE_TARGET)
    rng = np.random.default_rng(SEED)
    geom = {'stlBoundsM': list(body), 'simplifiedBoundsM': list(simple.GetBounds()),
            'dimensionsM': [length, right-left, roof-bottom],
            'originalTriangles': vehicle.GetNumberOfPolys(), 'simplifiedTriangles': simple.GetNumberOfPolys(),
            'reductionFraction': 1-simple.GetNumberOfPolys()/vehicle.GetNumberOfPolys(),
            'originalToSimplified': surface_distance(vehicle, simple, rng),
            'simplifiedToOriginal': surface_distance(simple, vehicle, rng),
            'topology': topology, 'sectionSegments': len(edges), 'closedLoops': len(loops),
            'ambiguousSectionComponents': rejected, 'verificationSections': side_info}
    print('Geometría simplificada:', geom['simplifiedTriangles'], 'triángulos', flush=True)
    with publishing_directory() as out:
        scene_bounds = write_glb(out / 'vehicle.glb', simple, x0, z0)
        field.tofile(out / 'velocity.bin')
        mask.tofile(out / 'validity.bin')
        shutil.copyfile(local_path('LICENSE.txt'), out / 'LICENSE.txt')
        shutil.copyfile(Path(__file__).with_name('ATTRIBUTION.md'), out / 'ATTRIBUTION.md')
        metadata = {
            'schemaVersion': 1,
            'grid': {'columns': selected['columns'], 'rows': selected['rows'],
                     'xMin': x0, 'xMax': x1, 'verticalMin': z0, 'verticalMax': z1},
            'coordinateSystem': {'horizontalAxis': 'x', 'verticalAxis': 'z', 'normalAxis': 'y', 'planeOffset': 0},
            'units': {'position': 'm', 'velocity': 'm/s'},
            'source': {'kind': 'cfd', 'id': f'drivaerml-{CASE}-y0', 'dataset': DATASET, 'revision': REVISION,
                       'caseId': CASE, 'geometry': STL, 'slice': SLICE, 'array': ARRAY, 'association': 'cell',
                       'license': 'CC BY-SA 4.0', 'resampling': 'Containing projected VTP polygon, native cell vector',
                       'referenceSpeed': REFERENCE_SPEED},
            'vehicleName': 'DrivAer Notchback', 'displayMaxSpeed': DISPLAY_MAX,
            'inputs': {name: {'bytes': s, 'sha256': h} for name, (s, h) in INPUTS.items()},
            'transform': {'positions': ['X - xMin', 'Z - verticalMin', '-Y'], 'vectors': ['Ux', 'Uz', '-Uy'],
                          'vehicleGlbFrame': 'scene', 'vehicleBoundsSceneM': scene_bounds},
            'processing': {'locator': 'vtkStaticCellLocator', 'decimator': 'vtkQuadricDecimation',
                           'triangleTarget': TRIANGLE_TARGET, 'seed': SEED,
                           'solidPolicy': 'Agreement of closed STL XZ sections, only without VTP support',
                           'solidSectionOffsetsM': offsets,
                           'groundZ': z0, 'inletDirection': '+X', 'cropVehicleLengths': [0.5, 1.6, 0.55]},
            'artifacts': {p.name: {'bytes': p.stat().st_size, 'sha256': sha256(p)} for p in sorted(out.iterdir())},
        }
        (out / 'metadata.json').write_text(json.dumps(metadata, indent=2)+'\n', encoding='utf-8', newline='\n')
        validate_package(out)
        PUBLIC.mkdir(exist_ok=True)
        for path in sorted(out.iterdir(), key=lambda p: p.name == 'metadata.json'):
            path.replace(PUBLIC / path.name)
    summary = {'geometry': geom, 'vtpBoundsM': list(raw_bounds), 'vtpPoints': native.GetNumberOfPoints(),
               'vtpPolygons': native.GetNumberOfPolys(), 'projectedTriangles': projected.GetNumberOfPolys(),
               'inflowProbeXYZ': vectors[inflow_ids].tolist(), 'inflowProbeXZ': inflow.tolist(),
               'maxNormalizedSpeedDifference': norm_error,
               'selection': [selected['columns'], selected['rows']], 'cropM': list(bounds),
               'resolutions': resolutions}
    (WORK / 'validation.json').write_text(json.dumps(summary, indent=2)+'\n', encoding='utf-8', newline='\n')
    diagnostic(WORK / 'registro-stl-vtp.png', native, (raw_bounds[0], raw_bounds[1], *raw_bounds[4:]),
               edges, sections, bounds, mask)


if __name__ == '__main__':
    main()
