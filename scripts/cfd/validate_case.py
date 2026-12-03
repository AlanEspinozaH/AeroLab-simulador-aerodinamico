"""Independent off-grid validation against ray intersections with the original VTP."""
import argparse
import json
from pathlib import Path

import numpy as np
import vtk
from vtk.util.numpy_support import numpy_to_vtk, vtk_to_numpy

from case_geometry import confirmed_interior, connectivity, vertices
from download_case import PUBLIC, sha256

SEED = 407411
REFERENCE_SPEED = 38.889
ARRAY = 'UMeanTrim'


def native_ids(mesh, points):
    # Some nonplanar native polygons are missed by VTK's polygon ray test.
    # Triangulate in original XYZ, preserving the parent cell ID and Y offsets.
    original = vtk.vtkPolyData()
    original.ShallowCopy(mesh)
    parents = numpy_to_vtk(np.arange(mesh.GetNumberOfCells(), dtype=np.int64), deep=True)
    parents.SetName('reference_cell')
    original.GetCellData().AddArray(parents)
    triangles = vtk.vtkTriangleFilter()
    triangles.SetInputData(original)
    triangles.Update()
    surface = triangles.GetOutput()
    mapping = vtk_to_numpy(surface.GetCellData().GetArray('reference_cell'))
    locator = vtk.vtkCellLocator()
    locator.SetDataSet(surface)
    locator.BuildLocator()
    y_min, y_max = mesh.GetBounds()[2:4]
    ids = np.full(len(points), -1, dtype=np.int64)
    t = vtk.reference(0.)
    sub_id, cell_id = vtk.reference(0), vtk.reference(0)
    hit, pcoords = [0.] * 3, [0.] * 3
    cell = vtk.vtkGenericCell()
    for i, (x, z) in enumerate(points):
        if locator.IntersectWithLine((x, y_min-.001, z), (x, y_max+.001, z), 1e-8,
                                     t, hit, pcoords, sub_id, cell_id, cell):
            ids[i] = mapping[int(cell_id)]
    return ids


def reference_samples(mesh, vectors, bounds, body, edges, sections):
    rng = np.random.default_rng(SEED)
    x0, x1, z0, z1 = bounds
    nose, tail, _, _, _, roof = body
    length = tail-nose
    surface_below = edges.min(axis=(0, 1))[1]
    candidate = edges[rng.integers(0, len(edges), 10000)]
    tip = candidate[:, 0]+rng.random((len(candidate), 1))*(candidate[:, 1]-candidate[:, 0])
    near = tip+rng.uniform(-.055, .055, tip.shape)
    near = near[(near[:, 0]>=x0)&(near[:, 0]<x1)&(near[:, 1]>=z0)&(near[:, 1]<z1)][:6000]
    boundary = vtk.vtkFeatureEdges()
    boundary.SetInputData(mesh)
    boundary.FeatureEdgesOff()
    boundary.ManifoldEdgesOff()
    boundary.NonManifoldEdgesOff()
    boundary.Update()
    outline = boundary.GetOutput()
    _, outline_ids = connectivity(outline.GetLines())
    segments = vertices(outline)[outline_ids.reshape(-1, 2)][:, :, [0, 2]]
    middle = segments.mean(axis=1)
    segments = segments[(middle[:, 0]>=x0)&(middle[:, 0]<x1)&(middle[:, 1]>=z0)&(middle[:, 1]<z1)]
    candidate = segments[rng.integers(0, len(segments), 10000)]
    tip = candidate[:, 0]+rng.random((len(candidate), 1))*(candidate[:, 1]-candidate[:, 0])
    edge = tip+rng.uniform(-.025, .025, tip.shape)
    edge = edge[(edge[:, 0]>=x0)&(edge[:, 0]<x1)&(edge[:, 1]>=z0)&(edge[:, 1]<z1)][:5000]
    zone = {
        'global': rng.uniform((x0, z0), (x1, z1), (24000, 2)),
        'freeStream': rng.uniform((x0, z0+.03), (nose-.15*length, z1), (5000, 2)),
        'nearSurface': near,
        'above': rng.uniform((nose, roof+.08), (tail, z1), (5000, 2)),
        'wake': rng.uniform((tail, z0+.005), (x1, roof+.28*length), (6000, 2)),
        'coverageEdges': edge,
        'ground': rng.uniform((x0, z0), (x1, min(z0+.09, z1)), (5000, 2)),
        'underbody': rng.uniform((nose, z0+.001), (tail, max(surface_below+.18, z0+.1)), (5000, 2)),
    }
    samples = {}
    for name, points in zone.items():
        ids = native_ids(mesh, points)
        supported = ids >= 0
        flags = np.where(supported, 1, np.where(confirmed_interior(points, sections), 2, 0))
        reference = np.zeros((len(points), 3), dtype=np.float64)
        reference[supported] = vectors[ids[supported]]
        samples[name] = (points, flags, reference)
    return samples


def metrics(points, truth, reference, bounds, field, flags):
    rows, cols = flags.shape
    x0, x1, z0, z1 = bounds
    col = np.minimum(cols-1, np.floor((points[:, 0]-x0)*cols/(x1-x0)).astype(int))
    row = np.minimum(rows-1, np.floor((points[:, 1]-z0)*rows/(z1-z0)).astype(int))
    estimate = flags[row, col]
    overlap = (truth == 1) & (estimate == 1)
    observed = field[row[overlap], col[overlap]].astype('float64')
    expected = reference[overlap]
    error = observed-expected
    norms = np.linalg.norm(error, axis=1)
    transition = np.bincount(3*truth+estimate, minlength=9).reshape(3, 3)
    result = {'samples': len(points), 'jointValid': int(overlap.sum()),
              'validReferenceFraction': float(np.mean(truth == 1)), 'validGridFraction': float(np.mean(estimate == 1)),
              'maskMismatchFraction': float(np.mean(truth != estimate)), 'maskConfusion': transition.tolist()}
    if norms.size:
        rmse = float(np.sqrt(np.mean(norms**2)))
        result.update({'maeXYZ': np.mean(abs(error), axis=0).tolist(),
                       'rmseXYZ': np.sqrt(np.mean(error**2, axis=0)).tolist(),
                       'magnitudeRmse': float(np.sqrt(np.mean((np.linalg.norm(observed, axis=1)-
                                                               np.linalg.norm(expected, axis=1))**2))),
                       'vectorRmse': rmse, 'normalizedVectorRmse': rmse/REFERENCE_SPEED,
                       'vectorErrorP95': float(np.percentile(norms, 95))})
    return result


def validate_package(directory):
    metadata = json.loads((directory / 'metadata.json').read_text(encoding='utf-8'))
    grid = metadata['grid']
    cells = grid['rows'] * grid['columns']
    for file, info in metadata['artifacts'].items():
        path = directory / file
        if path.stat().st_size != info['bytes'] or sha256(path) != info['sha256']:
            raise ValueError(f'Tamaño o hash incorrecto: {file}')
    if (directory / 'velocity.bin').stat().st_size != 12*cells or (directory / 'validity.bin').stat().st_size != cells:
        raise ValueError('La rejilla no coincide con los binarios')
    field = np.fromfile(directory / 'velocity.bin', dtype='<f4').reshape(-1, 3)
    mask = np.fromfile(directory / 'validity.bin', dtype='u1')
    if (mask > 2).any() or not np.isfinite(field[mask == 1]).all() or not np.any(mask == 1):
        raise ValueError('La máscara o las velocidades no son válidas')
    levels, counts = np.unique(mask, return_counts=True)
    print('Paquete verificado:', dict(zip(levels.tolist(), counts.tolist())), 'celdas')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('directory', nargs='?', default=PUBLIC, type=Path)
    validate_package(parser.parse_args().directory)
