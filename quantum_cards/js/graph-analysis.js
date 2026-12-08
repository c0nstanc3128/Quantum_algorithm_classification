/*
 * graph-analysis.js — pure graph algorithms (no DOM):
 * metrics (components, diameter, betweenness) and shortest path.
 */
(() => {
    const QE = window.QuantumEditor;

    /* Undirected edge key, independent of the endpoint order */
    const pairKey = (a, b) => (a < b ? a + "|" + b : b + "|" + a);

    /* Above this size the O(n·m) metrics are skipped */
    const MAX_NODES_FOR_METRICS = 400;

    function connectedComponents(nodes, adj) {
        const seen = new Set();
        const components = [];
        for (const start of nodes) {
            if (seen.has(start.k)) continue;
            const stack = [start.k];
            const component = [];
            seen.add(start.k);
            while (stack.length) {
                const u = stack.pop();
                component.push(u);
                for (const v of adj.get(u)) {
                    if (!seen.has(v)) {
                        seen.add(v);
                        stack.push(v);
                    }
                }
            }
            components.push(component);
        }
        return components.sort((a, b) => b.length - a.length);
    }

    /* Longest shortest path inside the largest component (BFS from each node) */
    function diameter(component, adj) {
        let result = 0;
        if (!component || component.length <= 1) return result;
        for (const source of component) {
            const distance = new Map([[source, 0]]);
            const queue = [source];
            while (queue.length) {
                const u = queue.shift();
                for (const v of adj.get(u)) {
                    if (!distance.has(v)) {
                        distance.set(v, distance.get(u) + 1);
                        queue.push(v);
                    }
                }
            }
            for (const d of distance.values()) result = Math.max(result, d);
        }
        return result;
    }

    /* Brandes' algorithm for betweenness centrality (unweighted, undirected) */
    function betweenness(nodes, adj) {
        const keys = nodes.map((n) => n.k);
        const centrality = new Map(keys.map((k) => [k, 0]));
        for (const source of keys) {
            const stack = [];
            const predecessors = new Map(keys.map((k) => [k, []]));
            const sigma = new Map(keys.map((k) => [k, 0]));
            const distance = new Map(keys.map((k) => [k, -1]));
            const queue = [source];
            sigma.set(source, 1);
            distance.set(source, 0);

            while (queue.length) {
                const v = queue.shift();
                stack.push(v);
                for (const w of adj.get(v)) {
                    if (distance.get(w) < 0) {
                        distance.set(w, distance.get(v) + 1);
                        queue.push(w);
                    }
                    if (distance.get(w) === distance.get(v) + 1) {
                        sigma.set(w, sigma.get(w) + sigma.get(v));
                        predecessors.get(w).push(v);
                    }
                }
            }

            const delta = new Map(keys.map((k) => [k, 0]));
            while (stack.length) {
                const w = stack.pop();
                for (const v of predecessors.get(w)) {
                    delta.set(v, delta.get(v) + sigma.get(v) / sigma.get(w) * (1 + delta.get(w)));
                }
                if (w !== source) centrality.set(w, centrality.get(w) + delta.get(w));
            }
        }
        /* Undirected graph: every path was counted twice */
        for (const [k, v] of centrality) centrality.set(k, v / 2);
        return centrality;
    }

    function computeStats(nodes, edges, adj) {
        const n = nodes.length;
        const m = edges.length;
        const components = connectedComponents(nodes, adj);
        const big = n <= MAX_NODES_FOR_METRICS; /* "small enough to analyse" */

        return {
            n,
            m,
            density: n > 1 ? 2 * m / (n * (n - 1)) : 0,
            avg: n ? 2 * m / n : 0,
            comps: components.length,
            largest: components[0]?.length || 0,
            isolated: nodes.filter((x) => !x.deg).length,
            diam: big ? diameter(components[0], adj) : null,
            bc: big ? betweenness(nodes, adj) : new Map(nodes.map((x) => [x.k, 0])),
            big
        };
    }

    /* Breadth-first shortest path; returns [] when unreachable */
    function shortestPath(adj, from, to) {
        const previous = new Map([[from, null]]);
        const queue = [from];
        while (queue.length) {
            const u = queue.shift();
            if (u === to) break;
            for (const v of adj.get(u)) {
                if (!previous.has(v)) {
                    previous.set(v, u);
                    queue.push(v);
                }
            }
        }
        if (!previous.has(to)) return [];
        const path = [];
        for (let u = to; u != null; u = previous.get(u)) path.unshift(u);
        return path;
    }

    QE.graphAnalysis = Object.freeze({ pairKey, computeStats, shortestPath });
})();
