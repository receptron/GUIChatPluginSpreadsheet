# Clustering and distance matrices (#1587)

Part of #1583; reopens the decline in #158 (the user approved reopening it on 2026-12-12).

Today there is no clustering and no distance between numeric rows; segmentation or a multivariate outlier
check needs a Python round trip.

## Functions

- `DISTANCE.MATRIX(a, [b], [metric])`: scipy's `pdist` laid out square (`squareform`) for `a` alone, or
  `cdist(a, b)`. metric `"euclidean"` (default), `"sqeuclidean"`, `"cityblock"`, `"chebyshev"`, `"cosine"`,
  `"correlation"`, `"minkowski:p"` or `"mahalanobis"` (VI the inverse of the sample covariance of `a`, or of
  `a` and `b` stacked, as scipy does).
- `MAHALANOBIS(x, data)`: each row of `x` against the mean and sample covariance of `data`.
- `KMEANS(data, k, [seed], [init], [part])`: Lloyd iterations as `sklearn.cluster.KMeans(n_init=1)`.
  - init a block of k starting centres, or left out: scikit-learn's greedy k-means++ drawn from numpy's
    `RandomState(seed)` (the MT19937 stream SAMPLE uses, seed read as SAMPLE reads it, 0 when left out), so a
    seed answers what scikit-learn answers with `random_state=seed`.
  - Iterates until no label changes (sklearn with `tol=0`); an empty cluster takes the point farthest from its
    centre, as sklearn relocates it.
  - part `"labels"` (default, 0-based as sklearn, a column aligned with the rows), `"centers"` or `"inertia"`.
- `LINKAGE(data, [method], [metric])`: scipy's (n − 1) × 4 merge table; methods `"ward"`, `"single"`,
  `"complete"`, `"average"`, `"weighted"`, `"centroid"`, `"median"`.
  - Closest pair merged at each step with the Lance–Williams update scipy uses; for the monotone methods the
    table is ordered by distance and relabelled (scipy's `label`), for centroid and median it keeps merge order.
- `CLUSTERS(data, n_clusters, [method], [metric])`: `fcluster(linkage, n, "maxclust")` labels, 1-based,
  numbered in the order scipy's `cluster_monocrit` walk finishes them; n_clusters at or above the rows puts each
  row alone in row order, as scipy does.
- Ties between distances are not pinned: the merge table may number tied merges differently from scipy's.
- `DBSCAN(data, eps, [min_samples], [metric])`: `sklearn.cluster.DBSCAN` labels, −1 for noise; a point counts
  itself among its neighbours.

## Rows and errors (shared)

- Listwise reading through `completeRows.ts` (from #1586): a row with a blank, text or logical is left out
  and answered blank in a labels column; an error cell is the answer.
- k < 1, k above the distinct rows, n_clusters < 1: `#NUM!`. eps ≤ 0, min_samples < 1: `#NUM!`.
- Ward, centroid or median with a metric other than Euclidean: `#VALUE!`, as scipy refuses them. An unknown
  metric, method or part: `#VALUE!`. Minkowski p below 1: `#NUM!`.
- A singular covariance (Mahalanobis): `#NUM!`. Zero-length vector under cosine or correlation: `#DIV/0!`.
- Cost is quadratic in rows: past a stated pair cap (`MAX_DISTANCE_PAIRS`) the answer is `#NUM!`, the
  reason in each function's description, as FUZZYLOOKUP caps its pairs.

## Code (pure rules in their own files under src/engine/functions)

- `distance-metrics-math.ts`: metric parsing and the pairwise distances.
- `kmeans-math.ts`, `linkage-math.ts`, `flat-clusters-math.ts`, `dbscan-math.ts`.
- `clustering.ts`: argument reading and registration.

## Verification

- `tests/tools/generate_clustering_reference.py` (uv; scipy 1.18.1, scikit-learn 1.10.0 pinned) writes the
  fixture; the test compares distances to a tight relative tolerance, linkage tables exactly in their ids and
  sizes and tightly in their heights, fcluster and DBSCAN labels exactly, and KMeans, from given centres and
  from seeded k-means++, exactly in its labels and tightly in its centres and inertia.
- Argument rules both ways; generated properties with a printed seed (symmetry and zero diagonal of a
  distance matrix, triangle inequality for the metrics that are metrics, k-means inertia never above the
  inertia of its starting centres, labels aligned with rows).
