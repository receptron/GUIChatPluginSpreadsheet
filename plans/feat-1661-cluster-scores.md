# Clustering evaluation scores (#1661)

Part of #1675.

## Goal

KMEANS, CLUSTERS and DBSCAN give labels; nothing scores them. Add two functions, as scikit-learn 1.10.0 computes them:

- `CLUSTER.SCORE(data, labels, [metric], [distance])`: internal scores of one labelling of the data.
  - `"silhouette"` (the default): `silhouette_score`, the mean of the per-row silhouettes.
  - `"silhouette_samples"`: `silhouette_samples`, a column beside the data rows.
  - `"calinski_harabasz"`: `calinski_harabasz_score`.
  - `"davies_bouldin"`: `davies_bouldin_score`.
  - distance: the metric names the clustering functions already read (`parseMetric`), silhouette only; the other two are Euclidean by definition, so another distance is `#VALUE!` for them.
- `CLUSTER.AGREEMENT(labels_true, labels_pred, [metric], [average_method])`: agreement of two labellings.
  - `"ari"` (the default) `adjusted_rand_score`; `"nmi"` `normalized_mutual_info_score` with average_method `"arithmetic"` (default), `"geometric"`, `"min"`, `"max"`; `"mi"` `mutual_info_score` (nats); `"homogeneity"`, `"completeness"`, `"v_measure"` from `homogeneity_completeness_v_measure`.

## Reading

- data is read listwise (`completeRows`), as the clustering functions read it; labels are paired with data rows by position. A row is used when its data row is complete and its label is not blank. Labels of another length than the data's rows are `#N/A`; an error cell is the answer; no usable row is `#CALC!`.
- Labels are numbers or text (TRUE/FALSE as 1/0), text alike without regard to case, as CONFUSION.MATRIX compares them. DBSCAN's −1 is a label like any other (one more cluster), as scikit-learn treats it.
- CLUSTER.AGREEMENT pairs its two lists as the model metrics do (`metricPairs`, `labelsOf`).

## Edge cases

- Internal scores: fewer than two clusters, or as many clusters as rows, is `#DIV/0!` (scikit-learn raises).
- A singleton cluster's silhouette is 0, and so is a row whose two distances are both 0 (scikit-learn's `nan_to_num`).
- Calinski-Harabasz is 1 when every cluster's spread is 0, as scikit-learn answers.
- Davies-Bouldin is 0 when every cluster's spread is 0 or every centroid coincides; two clusters with the same centroid are skipped. scikit-learn tests these with `isclose` (an absolute tolerance); the engine tests exact zero, so finely scaled data is not flattened to 0.
- The silhouette needs every row pair: past as many pairs as a sheet has cells it is `#NUM!`, as DISTANCE.MATRIX. A distance that is not a number (cosine of a row of zeros) is `#DIV/0!`.
- ARI uses exact integer pair counts (BigInt), as scikit-learn uses Python integers. The special cases (full agreement 1, one class on both sides 1 for NMI, MI 0 gives NMI 0, an entropy of 0 gives homogeneity/completeness 1, h + c = 0 gives V 0) follow scikit-learn.
- An answer past the largest number is `#NUM!`.

## Files

- `src/engine/functions/label-classes-math.ts`: labels to class indices (pure).
- `src/engine/functions/cluster-internal-scores-math.ts`: silhouette, Calinski-Harabasz, Davies-Bouldin (pure).
- `src/engine/functions/cluster-agreement-math.ts`: contingency, ARI, MI, entropies, NMI, homogeneity, completeness, V-measure (pure).
- `src/engine/functions/cluster-score-table-math.ts`: pairing data rows with labels, the refusals, and each internal score over them (pure).
- `src/engine/functions/metric-arg.ts`: the distance argument, moved from `clustering.ts` so both files share it.
- `src/engine/functions/cluster-evaluation.ts`: the handlers and registration.
- Tests: `tests/engine/test_clusterScores.ts`, fixture `tests/engine/fixtures/cluster-scores-reference.json` from `tests/tools/generate_cluster_scores_reference.py` (scikit-learn 1.10.0, numpy 2.5.2, scipy 1.18.1), pinned to the tolerance the issue states.
- README: the Statistical list and the Clustering section.
- SYSTEM_PROMPT is frozen: the sentence goes on #1274.
