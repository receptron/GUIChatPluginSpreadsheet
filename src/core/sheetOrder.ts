// Orders and loops in a directed graph of numbered nodes: the sheets in an order where every sheet
// comes after the sheets it reads (ties by tab order), and the nodes on a loop, as Tarjan's strongly
// connected components find them, walked without recursion so a long chain cannot overflow the stack. Pure.

/** An edge: `to` reads `from`. */
export interface Link {
  from: number;
  to: number;
}

/** Each node's next nodes, every list in ascending order without repeats. */
function nextNodes(count: number, links: readonly Link[]): number[][] {
  const next = Array.from({ length: count }, (): Set<number> => new Set());
  links.forEach(({ from, to }) => next[from]?.add(to));
  return next.map((nodes) => [...nodes].toSorted((a, b) => a - b));
}

/** The nodes in an order where each comes after every node linking to it, the lowest ready node first;
 *  null when some nodes lie on a loop, so no such order exists. */
export function linkOrder(count: number, links: readonly Link[]): number[] | null {
  const next = nextNodes(count, links);
  const waiting = Array.from({ length: count }, () => 0);
  next.forEach((nodes) => nodes.forEach((node) => (waiting[node] = (waiting[node] ?? 0) + 1)));
  const ready = waiting.flatMap((left, node) => (left === 0 ? [node] : []));
  const order: number[] = [];
  while (ready.length > 0) {
    ready.sort((a, b) => a - b);
    const node = ready.shift() ?? 0;
    order.push(node);
    (next[node] ?? []).forEach((after) => {
      waiting[after] = (waiting[after] ?? 0) - 1;
      if (waiting[after] === 0) ready.push(after);
    });
  }
  return order.length === count ? order : null;
}

/** Tarjan's bookkeeping for one walk. */
interface Walk {
  next: (node: number) => readonly number[];
  index: Map<number, number>;
  low: Map<number, number>;
  stack: number[];
  onStack: Set<number>;
  looped: Set<number>;
}

const visit = (walk: Walk, node: number): void => {
  walk.index.set(node, walk.index.size);
  walk.low.set(node, walk.index.size - 1);
  walk.stack.push(node);
  walk.onStack.add(node);
};

/** Pops the component `root` heads; keeps its nodes when it is a loop: more than one node, or one reading itself. */
function closeComponent(walk: Walk, root: number): void {
  const component = walk.stack.splice(walk.stack.lastIndexOf(root));
  component.forEach((node) => walk.onStack.delete(node));
  if (component.length > 1 || walk.next(root).includes(root)) component.forEach((node) => walk.looped.add(node));
}

const lower = (walk: Walk, node: number, value: number | undefined): void => {
  walk.low.set(node, Math.min(walk.low.get(node) ?? 0, value ?? 0));
};

/** Takes the frame's next edge: into a node not yet seen, or lowering the node's link to one on the stack; false when none is left. */
function followEdge(walk: Walk, frames: [number, number][], frame: [number, number]): boolean {
  const [node, edge] = frame;
  const target = walk.next(node)[edge];
  if (target === undefined) return false;
  frame[1] = edge + 1;
  if (!walk.index.has(target)) {
    visit(walk, target);
    frames.push([target, 0]);
  } else if (walk.onStack.has(target)) lower(walk, node, walk.index.get(target));
  return true;
}

/** Walks from `start` depth first with an explicit stack of (node, next edge to look at). */
function strongConnect(walk: Walk, start: number): void {
  visit(walk, start);
  const frames: [number, number][] = [[start, 0]];
  while (frames.length > 0) {
    const frame = frames.at(-1) ?? [start, 0];
    if (followEdge(walk, frames, frame)) continue;
    frames.pop();
    const node = frame[0];
    const parent = frames.at(-1);
    if (parent !== undefined) lower(walk, parent[0], walk.low.get(node));
    if (walk.low.get(node) === walk.index.get(node)) closeComponent(walk, node);
  }
}

/** The nodes `0 .. count-1` that lie on a loop of `next`. */
export function nodesOnLoops(count: number, next: (node: number) => readonly number[]): Set<number> {
  const walk: Walk = { next, index: new Map(), low: new Map(), stack: [], onStack: new Set(), looped: new Set() };
  Array.from({ length: count }, (_, node) => node).forEach((node) => {
    if (!walk.index.has(node)) strongConnect(walk, node);
  });
  return walk.looped;
}
