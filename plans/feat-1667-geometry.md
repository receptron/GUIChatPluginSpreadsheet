# Geodesic distance and computational geometry (#1667)

Part of #1675.

## Functions

| Function                                           | Answer                                                                               | Ground truth                                                                                                                                          |
| -------------------------------------------------- | ------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GEODIST(lat1, lon1, lat2, lon2, [unit], [model])` | distance; unit `km` (default), `m`, `mi`, `nmi`; model `wgs84` (default) or `sphere` | geographiclib 2.1 `Geodesic.WGS84.Inverse(...)["s12"]`; scikit-learn 1.10.0 `haversine_distances` times the mean Earth radius its documentation gives |
| `POLYGON.AREA(polygon)`                            | shoelace area                                                                        | shapely 2.2.0 `Polygon.area`                                                                                                                          |
| `POLYGON.CENTROID(polygon)`                        | x and y, spilled                                                                     | shapely `Polygon.centroid`                                                                                                                            |
| `POINT.IN.POLYGON(polygon, points, [boundary])`    | a TRUE/FALSE column                                                                  | shapely `contains`, or `covers` with boundary TRUE                                                                                                    |
| `CONVEXHULL(points)`                               | the hull's points, counter-clockwise from the lowest x then y                        | scipy 1.18.1 `ConvexHull(points).vertices`, compared up to rotation                                                                                   |
| `NEAREST(points, queries, [k], [metric])`          | per query: k row numbers, then k distances                                           | scipy `KDTree(points).query(x, k)`; haversine against scikit-learn's `haversine_distances`                                                            |

## Design

- Karney's inverse geodesic is transcribed from geographiclib 2.1 (MIT) for the distance only:
  `geodesic-angles-math.ts` (exact angle reductions), `geodesic-series-math.ts` (the sixth-order series,
  Clenshaw sums, astroid), `geodesic-math.ts` (the ellipsoid and the length integrals) and
  `geodesic-inverse-math.ts` (`_GenInverse`, `_InverseStart`, `_Lambda12`, step for step, Newton with the
  bisection fallback). The licence notice goes into THIRD_PARTY_NOTICES.
- `plane-geometry-math.ts`: area and centroid as GEOS computes them (a fan of triangles from the first
  vertex, coordinates relative to it); containment by the even-odd rule with exact orientation tests (reusing
  `orientation` from `delaunay-math.ts`), an edge point decided by `boundary`; Andrew's monotone chain with
  strict turns so points on an edge are left out, as Qhull does.
- `nearest-math.ts`: haversine as scikit-learn writes it, and brute-force k nearest with ties to the lower
  index, as KDTree returns them. Euclidean distance reuses `distanceOf(EUCLIDEAN)`.
- `geometry-table-math.ts`: tables read through `completeRows`; answers aligned with `alignedRows`; NEAREST
  capped by `MAX_DISTANCE_PAIRS` as DISTANCE.MATRIX is. Mile and nautical-mile sizes come from `unitTable.ts`.
- GEODIST is elementwise.

## Errors

- A latitude outside [−90, 90]: `#NUM!`. An unknown unit, model or metric: `#VALUE!`.
- A polygon row that is not two numbers: `#VALUE!`; fewer than three vertices: `#NUM!`; a centroid of a
  polygon with no area: `#DIV/0!`.
- CONVEXHULL of points spanning no area: `#NUM!` (Qhull raises).
- NEAREST: different widths, or haversine off two columns, `#VALUE!`; no points `#CALC!`; k outside
  [1, the points] or too many pairs `#NUM!`.

## Tests

- A generator (`tests/tools/generate_geometry_reference.py`, uv inline dependencies on the pinned versions)
  writes a fixture: random, nearly antipodal, short, polar and equatorial geodesics; star-shaped polygons
  with points inside, outside and on edges; hulls of random clouds; KNN queries without ties.
- The engine test checks the fixture (the ellipsoid to the tolerance the issue pins), argument errors, and seeded
  properties: symmetry and the triangle inequality of GEODIST, area invariance under rotation of the vertex
  list and reversal, every hull point covering the cloud, NEAREST agreeing with DISTANCE.MATRIX.
