"""Section topology and glTF export in AeroLab's physical scene frame."""
from collections import defaultdict
import json
import struct

import numpy as np
from matplotlib.path import Path as Polygon
import vtk
from vtk.util.numpy_support import vtk_to_numpy


def vertices(mesh):
    return vtk_to_numpy(mesh.GetPoints().GetData())


def connectivity(cells):
    return vtk_to_numpy(cells.GetOffsetsArray()), vtk_to_numpy(cells.GetConnectivityArray())


def read_mesh(reader_type, path):
    reader = reader_type()
    reader.SetFileName(str(path))
    reader.Update()
    mesh = reader.GetOutput()
    if not mesh.GetNumberOfPolys():
        raise ValueError(f'Malla sin polígonos: {path}')
    return mesh


def section(mesh, offset=0.):
    plane = vtk.vtkPlane()
    plane.SetOrigin(0, offset, 0)
    plane.SetNormal(0, 1, 0)
    cutter = vtk.vtkCutter()
    cutter.SetCutFunction(plane)
    cutter.SetInputData(mesh)
    clean = vtk.vtkCleanPolyData()
    clean.SetTolerance(0)
    clean.SetInputConnection(cutter.GetOutputPort())
    clean.Update()
    cut = clean.GetOutput()
    points = vertices(cut)[:, [0, 2]]
    offsets, ids = connectivity(cut.GetLines())
    edges = np.array([(a, b) for start, end in zip(offsets[:-1], offsets[1:])
                      for a, b in zip(ids[start:end-1], ids[start+1:end]) if a != b])
    if not len(edges):
        raise ValueError('El STL no interseca Y=0')
    unique, counts = np.unique(np.sort(edges, axis=1), axis=0, return_counts=True)
    adjacent = defaultdict(list)
    for a, b in unique:
        adjacent[a].append(b)
        adjacent[b].append(a)
    ambiguous = set(unique[counts > 1].flat)
    remaining = set(adjacent)
    loops = []
    rejected = 0
    while remaining:
        first = min(remaining)
        component = set()
        pending = [first]
        while pending:
            a = pending.pop()
            if a in component:
                continue
            component.add(a)
            pending.extend(adjacent[a])
        remaining.difference_update(component)
        if len(component) < 3 or ambiguous.intersection(component) or any(len(adjacent[a]) != 2 for a in component):
            rejected += 1
            continue
        order = [first]
        before, current = first, min(adjacent[first])
        while current != first:
            order.append(current)
            before, current = current, next(a for a in adjacent[current] if a != before)
        contour = points[order + [first]].astype('float64')
        x, z = contour.T
        area = abs(np.dot(x[:-1], z[1:]) - np.dot(x[1:], z[:-1])) / 2
        if area > 1e-10:
            loops.append(contour)
        else:
            rejected += 1
    return points[unique], loops, rejected


def interior(points, loops):
    result = np.zeros(len(points), dtype=bool)
    for loop in loops:
        result ^= Polygon(loop).contains_points(points)
    return result


def confirmed_interior(points, sections):
    return np.logical_and.reduce([interior(points, loops) for loops in sections])


def surface_topology(mesh):
    edges = vtk.vtkFeatureEdges()
    edges.SetInputData(mesh)
    edges.FeatureEdgesOff()
    edges.ManifoldEdgesOff()
    edges.NonManifoldEdgesOff()
    edges.Update()
    boundary = edges.GetOutput().GetNumberOfLines()
    edges.BoundaryEdgesOff()
    edges.NonManifoldEdgesOn()
    edges.Update()
    non_manifold = edges.GetOutput().GetNumberOfLines()
    islands = vtk.vtkPolyDataConnectivityFilter()
    islands.SetInputData(mesh)
    islands.SetExtractionModeToAllRegions()
    islands.Update()
    return {'boundaryEdges': boundary, 'nonManifoldEdges': non_manifold,
            'connectedRegions': islands.GetNumberOfExtractedRegions()}


def decimate(mesh, faces):
    decimator = vtk.vtkQuadricDecimation()
    decimator.SetInputData(mesh)
    decimator.SetTargetReduction(1 - faces / mesh.GetNumberOfPolys())
    decimator.VolumePreservationOn()
    decimator.Update()
    normals = vtk.vtkPolyDataNormals()
    normals.SetInputConnection(decimator.GetOutputPort())
    normals.SetFeatureAngle(48)
    normals.ComputePointNormalsOn()
    normals.ComputeCellNormalsOff()
    normals.Update()
    return normals.GetOutput()


def surface_distance(source, target, rng, samples=10000):
    """Area-weighted samples and exact closest distance to a target triangle."""
    points = vertices(source)
    _, faces = connectivity(source.GetPolys())
    triangles = points[faces.reshape(-1, 3)]
    area = np.linalg.norm(np.cross(triangles[:, 1]-triangles[:, 0],
                                  triangles[:, 2]-triangles[:, 0]), axis=1).astype('float64')
    chosen = triangles[rng.choice(len(triangles), samples, p=area / area.sum())]
    u, v = rng.random((2, samples))
    weight = np.sqrt(u)
    probes = (1-weight)[:, None]*chosen[:, 0] + (weight*(1-v))[:, None]*chosen[:, 1] + (weight*v)[:, None]*chosen[:, 2]
    locator = vtk.vtkStaticCellLocator()
    locator.SetDataSet(target)
    locator.BuildLocator()
    closest = [0., 0., 0.]
    cell, sub_id, squared = vtk.reference(0), vtk.reference(0), vtk.reference(0.)
    generic_cell = vtk.vtkGenericCell()
    distance = np.empty(samples)
    for i, point in enumerate(probes):
        locator.FindClosestPoint(point, closest, generic_cell, cell, sub_id, squared)
        distance[i] = np.sqrt(float(squared))
    return {'samples': samples, 'rmseM': float(np.sqrt(np.mean(distance**2))),
            'p95M': float(np.percentile(distance, 95)), 'maxSampleM': float(distance.max())}


def to_scene(points, x_min=0., z_min=0.):
    return np.column_stack((points[:, 0]-x_min, points[:, 2]-z_min, -points[:, 1])).astype('<f4')


def write_glb(path, mesh, x_min, z_min):
    positions = to_scene(vertices(mesh), x_min, z_min)
    normals = to_scene(vtk_to_numpy(mesh.GetPointData().GetNormals()))
    _, indices = connectivity(mesh.GetPolys())
    indices = indices.astype('<u2' if len(positions) <= 65536 else '<u4')
    parts, views = [], []
    offset = 0
    for array, target in ((positions, 34962), (normals, 34962), (indices, 34963)):
        data = array.tobytes()
        views.append({'buffer': 0, 'byteOffset': offset, 'byteLength': len(data), 'target': target})
        aligned = data + b'\0' * (-len(data) % 4)
        parts.append(aligned)
        offset += len(aligned)
    bounds = {'min': positions.min(axis=0).tolist(), 'max': positions.max(axis=0).tolist()}
    descriptor = {
        'asset': {'version': '2.0', 'generator': 'AeroLab CFD'},
        'scene': 0, 'scenes': [{'nodes': [0]}], 'nodes': [{'mesh': 0, 'name': 'DrivAerML run_1'}],
        'meshes': [{'primitives': [{'attributes': {'POSITION': 0, 'NORMAL': 1}, 'indices': 2, 'material': 0}]}],
        'materials': [{'doubleSided': True, 'pbrMetallicRoughness': {
            'baseColorFactor': [0.25, 0.42, 0.52, 1], 'metallicFactor': 0.45, 'roughnessFactor': 0.45}}],
        'buffers': [{'byteLength': offset}], 'bufferViews': views,
        'accessors': [
            {'bufferView': 0, 'componentType': 5126, 'count': len(positions), 'type': 'VEC3', **bounds},
            {'bufferView': 1, 'componentType': 5126, 'count': len(normals), 'type': 'VEC3'},
            {'bufferView': 2, 'componentType': 5123 if indices.itemsize == 2 else 5125,
             'count': len(indices), 'type': 'SCALAR'},
        ],
    }
    layout = json.dumps(descriptor, separators=(',', ':')).encode()
    layout += b' ' * (-len(layout) % 4)
    binary = b''.join(parts)
    with path.open('wb') as file:
        file.write(struct.pack('<4sII', b'glTF', 2, 28 + len(layout) + len(binary)))
        file.write(struct.pack('<I4s', len(layout), b'JSON'))
        file.write(layout)
        file.write(struct.pack('<I4s', len(binary), b'BIN\0'))
        file.write(binary)
    return bounds
