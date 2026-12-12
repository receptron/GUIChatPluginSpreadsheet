# Graph algorithms over an edge list (#1598)

Part of #1583. Ground truth: networkx 3.7.

## Functions

- `GRAPH.PATH(edges, source, target, [directed])`: Dijkstra; spills a column, the nodes from source to target and then the total weight.
- `GRAPH.DISTANCES(edges, source, [directed])`: spills node and distance for each node reachable from source, nearest first (ties in first-appearance order).
- `GRAPH.CENTRALITY(edges, [measure], [directed])`: node and score for every node in first-appearance order. `"betweenness"` (the default, normalised), `"degree"`, `"closeness"` (Wasserman–Faust, as networkx's default), `"pagerank"` (alpha 0.85, networkx's power iteration, its tolerance and iteration cap).
- `GRAPH.COMPONENTS(edges)`: node and component number (1 for the first node's component, numbered by first appearance); edges read undirected.
- `GRAPH.TOPOSORT(edges)`: the nodes in a topological order (edges directed); a cycle is `#NUM!`.
- `GRAPH.MST(edges)`: Kruskal; spills source, target and weight of each edge kept, lightest first. A disconnected graph gives the minimum spanning forest, as networkx does.

## Edge table

- Two columns (source, target; every weight 1) or three (source, target, weight). Another width is `#VALUE!`.
- A wholly blank row is skipped; a row blank in some cells only is `#VALUE!`. An error cell is that error.
- A weight that is not a number is `#VALUE!`.
- Nodes are told apart exactly, as LOGRANK.TEST tells groups apart (1 and "1" differ), and are listed in order of first appearance, as networkx lists the nodes of a graph built edge by edge.
- Parallel edges collapse to one carrying the lightest weight (a shortest path or a spanning tree would use only that one). Self-loops are kept, as networkx keeps them.
- No edges at all is `#N/A`.

## Errors

- A negative weight is `#NUM!` wherever weights are read as distances: PATH, DISTANCES, and CENTRALITY's betweenness, closeness and pagerank. MST accepts negative weights (networkx does).
- A source or target not in the graph, or a target that cannot be reached, is `#N/A`.
- PageRank that does not converge within networkx's cap is `#NUM!`.
- A measure not in the list is `#VALUE!`.

## Weights in centrality

Betweenness and closeness use the weights as distances when the table has a third column (networkx `weight="weight"` / `distance="weight"`); pagerank uses them as link weights, as networkx's default does. Degree ignores them.

## Files

- `src/engine/functions/edge-list.ts`: reading the table into a graph (pure over cells).
- `src/engine/functions/min-heap.ts`: a binary heap for Dijkstra.
- `src/engine/functions/graph-paths-math.ts`: Dijkstra, path and distances.
- `src/engine/functions/graph-centrality-math.ts`: degree, Brandes betweenness, closeness, pagerank.
- `src/engine/functions/graph-structure-math.ts`: components, topological order, Kruskal.
- `src/engine/functions/graph.ts`: handlers and registration.
- `tests/tools/generate_graph_reference.py`, `tests/engine/fixtures/graph-reference.json`, `tests/engine/test_graph.ts`.

## Tests

Fixture cases from networkx; where several paths, orders or trees are equally right, the test checks the total and the validity rather than the sequence. Generated properties under `GRAPH_SEED`: a path's edges exist and sum to its total, which equals the target's distance; a topological order puts every edge forward; the spanning forest has nodes − components edges; degree centralities sum to 2m/(n − 1) without self-loops; PageRank sums to 1.
