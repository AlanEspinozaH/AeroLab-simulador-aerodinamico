from pathlib import Path
import struct
from tempfile import TemporaryDirectory
import unittest

import numpy as np
import vtk
from vtk.util.numpy_support import vtk_to_numpy

from case_geometry import decimate, interior, section, to_scene, write_glb
from preprocess_case import grid_points, project_cut, sample_grid
from validate_case import metrics, native_ids


def fixture():
    points = vtk.vtkPoints()
    cells = vtk.vtkCellArray()
    for x in (0, 2):
        polygon = vtk.vtkQuad()
        for i, (xx, z) in enumerate(((x, 0), (x+1, 0), (x+1, 1), (x, 1))):
            index = points.InsertNextPoint(xx, .00025+z*.0001, z)
            polygon.GetPointIds().SetId(i, index)
        cells.InsertNextCell(polygon)
    mesh = vtk.vtkPolyData()
    mesh.SetPoints(points)
    mesh.SetPolys(cells)
    return mesh


class PipelineTests(unittest.TestCase):
    def test_native_queries_distinguish_coverage_and_parent_cell(self):
        points = [[.19, .35], [1.6, .85], [2.64, .2], [3.2, .8]]
        self.assertEqual(native_ids(fixture(), points).tolist(), [0, -1, 1, -1])

    def test_grid_preserves_valid_zero_xyz_and_separate_invalid_states(self):
        mesh = project_cut(fixture())
        original = vtk_to_numpy(mesh.GetCellData().GetArray('native_cell'))
        locator = vtk.vtkStaticCellLocator()
        locator.SetDataSet(mesh)
        locator.BuildLocator()
        loops = [np.array([[1, 0], [1.5, 0], [1.5, 1], [1, 1], [1, 0]])]
        vectors = np.array([[0., 0., 0.], [3., -12., 4.]], dtype='float32')
        field, mask, error, overlap = sample_grid(locator, original, vectors, (0, 3, 0, 1), 6, 2, [loops])
        self.assertEqual(mask.tolist(), [[1, 1, 2, 0, 1, 1]] * 2)
        np.testing.assert_array_equal(field[0, [0, 5]], vectors)
        self.assertEqual(field.dtype.str, '<f4')
        self.assertEqual((error, overlap), (0, 0))
        np.testing.assert_allclose(grid_points((0, 3, 0, 1), 6, 2)[[0, 6]], [[.25, .25], [.25, .75]])

    def test_metrics_use_off_grid_reference_and_expose_mask_mismatches(self):
        result = metrics(np.array([[.23, .2], [1.3, .9]]), np.array([1, 2]), np.zeros((2, 3)),
                         (0, 2, 0, 1), np.array([[[3, 0, 4], [0, 0, 0]]]), np.array([[1, 0]]))
        self.assertEqual(result['vectorRmse'], 5)
        self.assertEqual(result['rmseXYZ'], [3, 0, 4])
        self.assertEqual(result['maskMismatchFraction'], .5)
        self.assertEqual(result['maskConfusion'][2][0], 1)

    def test_closed_section_and_gltf_frame(self):
        cube = vtk.vtkCubeSource()
        cube.SetBounds(1, 3, -1, 1, 2, 4)
        triangle = vtk.vtkTriangleFilter()
        triangle.SetInputConnection(cube.GetOutputPort())
        clean = vtk.vtkCleanPolyData()
        clean.SetInputConnection(triangle.GetOutputPort())
        clean.Update()
        mesh = clean.GetOutput()
        _, loops, rejected = section(mesh)
        self.assertEqual((len(loops), rejected), (1, 0))
        self.assertEqual(interior([[2, 3], [0, 3]], loops).tolist(), [True, False])
        np.testing.assert_array_equal(to_scene(np.array([[2, 1, 4]]), 1, 2), [[1, 2, -1]])
        with TemporaryDirectory() as scratch:
            output = Path(scratch) / 'vehicle.glb'
            bounds = write_glb(output, decimate(mesh, 12), 1, 2)
            self.assertEqual(bounds, {'min': [0, 0, -1], 'max': [2, 2, 1]})
            self.assertEqual(struct.unpack('<4sII', output.read_bytes()[:12]), (b'glTF', 2, output.stat().st_size))


if __name__ == '__main__':
    unittest.main()
