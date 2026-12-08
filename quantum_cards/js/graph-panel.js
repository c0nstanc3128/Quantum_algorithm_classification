/*
 * graph-panel.js — graph side panel (#gside, inside the inspector):
 * selected node, shortest path, metrics, rankings and graph export.
 */
(() => {
    const QE = window.QuantumEditor;
    const { $, esc, get, download } = QE.utils;
    const state = QE.state;
    const { axisLabel, axisValue, sortValues, colorFor } = QE.model;
    const { tag } = QE.cardView;

    const graph = state.graph;

    /* Axes shown as badges for the selected node */
    const BADGE_AXES = ["hardware_regime", "hardware.evidence_max", "regime_classification.regime_status"];

    const nodeName = (key) => esc(graph.nodeMap.get(key)?.name || key);
    const nodeLink = (key) => `<a class="rel" data-action="graph-focus" data-k="${esc(key)}">${nodeName(key)}</a>`;

    function selectedNodeHtml(node) {
        if (!node) {
            return '<div class="f hint">Click a node to select it. Double-click opens its card. Drag to move, wheel to zoom.</div>';
        }
        const badges = [...new Set([graph.color, graph.ring, graph.group, ...BADGE_AXES].filter(Boolean))].map((key) => {
            const value = axisValue(node.a, key);
            if (!value) return "";
            const values = key === graph.color ? graph.colorValues : key === graph.ring ? graph.ringValues : sortValues(key, graph.clusters.keys());
            return tag(axisLabel(key) + ": " + value, colorFor(key, value, values));
        }).join("");
        const neighbours = [...graph.adj.get(node.k)].slice(0, 14).map(nodeLink).join(", ");

        return `<div class="f"><b>Selected node</b>` +
            `<div><strong>${esc(node.name)}</strong></div>` +
            `<div class="badges">${badges}</div>` +
            `<div class="hint">degree ${node.deg}${graph.scope === "all" ? " · deck: " + esc(state.data.decks[node.di].name) : ""}</div>` +
            `<div>${neighbours || '<span class="hint">no neighbours</span>'}</div>` +
            `<div class="bar node-actions">` +
                `<button data-action="graph-open">Open card</button>` +
                `<button data-action="graph-path-from">Path from</button>` +
                `<button data-action="graph-path-to">Path to</button>` +
            `</div>` +
            `</div>`;
    }

    function pathHtml() {
        const from = graph.from && graph.nodeMap.has(graph.from) ? nodeLink(graph.from) : '<span class="hint">from: –</span>';
        const to = graph.to && graph.nodeMap.has(graph.to) ? nodeLink(graph.to) : '<span class="hint">to: –</span>';
        let result = "";
        if (graph.path !== null) {
            result = graph.path.length
                ? `<div>Length <b class="path-length">${graph.path.length - 1}</b>: ${graph.path.map(nodeLink).join(" → ")}</div>`
                : "<div>No path in the current graph.</div>";
        }
        const clear = graph.from || graph.to ? '<button class="clear-path" data-action="graph-path-clear">Clear path</button>' : "";
        return `<div class="f"><b>Shortest path (hops)</b><div>${from} → ${to}</div>${result}${clear}</div>`;
    }

    function metricsHtml(s) {
        return `<div class="f"><b>Graph metrics (visible graph)</b><ul>` +
            `<li>Nodes ${s.n} · edges ${s.m}</li>` +
            `<li>Density ${(s.density * 100).toFixed(1)}% · avg degree ${s.avg.toFixed(2)}</li>` +
            `<li>Components ${s.comps} (largest ${s.largest})</li>` +
            `<li>Isolated nodes ${s.isolated}</li>` +
            `<li>Diameter ${s.diam == null ? "n/a (large graph)" : s.diam}</li>` +
            `<li>Broken related-links ${graph.broken}</li>` +
            `</ul></div>`;
    }

    function rankingHtml(nodes, format) {
        return nodes.length
            ? `<ol class="rank-list">${nodes.map((n) => `<li>${nodeLink(n.k)} <span class="hint">${format(n)}</span></li>`).join("")}</ol>`
            : '<span class="hint">none</span>';
    }

    function render() {
        const panel = $("#gside");
        if (!panel) return;
        const stats = graph.stats;
        const focused = graph.focus && graph.nodeMap.get(graph.focus);

        const mostConnected = graph.nodes.filter((n) => n.deg).sort((a, b) => b.deg - a.deg).slice(0, 5);
        const bridges = stats.big
            ? rankingHtml(
                graph.nodes.filter((n) => stats.bc.get(n.k) > 0).sort((a, b) => stats.bc.get(b.k) - stats.bc.get(a.k)).slice(0, 5),
                (n) => stats.bc.get(n.k).toFixed(1)
            )
            : '<span class="hint">skipped for large graphs</span>';

        panel.innerHTML =
            selectedNodeHtml(focused) +
            pathHtml() +
            metricsHtml(stats) +
            `<div class="f"><b>Most connected (degree)</b>${rankingHtml(mostConnected, (n) => n.deg)}</div>` +
            `<div class="f"><b>Bridges (betweenness)</b>${bridges}</div>` +
            `<div class="f"><b>Export this graph</b><div class="bar export-actions">` +
                `<button data-action="graph-export" data-format="csv">Edge list CSV</button>` +
                `<button data-action="graph-export" data-format="graphml">GraphML</button>` +
                `<button data-action="graph-export" data-format="dot">DOT</button>` +
            `</div></div>` +
            (focused && focused.di === state.data.active
                ? `<details class="f" open><summary>Card details</summary>${QE.cardView.render(focused.a)}</details>`
                : "");
    }

    /* ---------- Export: CSV edge list, GraphML, Graphviz DOT ---------- */

    function exportGraph(format) {
        const nodes = graph.nodes;
        const edges = graph.edges;
        if (!nodes.length) {
            alert("The graph is empty.");
            return;
        }
        const csvQuote = (s) => {
            s = String(s);
            return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
        };
        const dotQuote = (s) => String(s).replace(/"/g, '\\"');

        if (format === "csv") {
            const rows = edges.map((e) => [e.a, e.b, e.w, [...e.t].join("+")].map(csvQuote).join(","));
            download("source,target,weight,type\n" + rows.join("\n"), "quantum-graph-edges.csv", "text/csv");
        } else if (format === "dot") {
            const dot = `graph quantum {\n` +
                nodes.map((n) => `  "${dotQuote(n.k)}" [label="${dotQuote(n.name)}"];`).join("\n") + "\n" +
                edges.map((e) => `  "${dotQuote(e.a)}" -- "${dotQuote(e.b)}" [weight=${e.w}];`).join("\n") +
                `\n}\n`;
            download(dot, "quantum-graph.dot", "text/vnd.graphviz");
        } else {
            const keys =
                '<key id="name" for="node" attr.name="name" attr.type="string"/>' +
                '<key id="cat" for="node" attr.name="category" attr.type="string"/>' +
                '<key id="reg" for="node" attr.name="hardware_regime" attr.type="string"/>' +
                '<key id="rst" for="node" attr.name="regime_status" attr.type="string"/>' +
                '<key id="hev" for="node" attr.name="hardware_evidence_max" attr.type="string"/>' +
                '<key id="w" for="edge" attr.name="weight" attr.type="double"/>';
            const nodeXml = nodes.map((n) =>
                `<node id="${esc(n.k)}">` +
                `<data key="name">${esc(n.name)}</data>` +
                `<data key="cat">${esc(n.a.category)}</data>` +
                `<data key="reg">${esc(n.a.hardware_regime)}</data>` +
                `<data key="rst">${esc(get(n.a, "regime_classification.regime_status"))}</data>` +
                `<data key="hev">${esc(get(n.a, "hardware.evidence_max"))}</data>` +
                `</node>`
            ).join("");
            const edgeXml = edges.map((e) => `<edge source="${esc(e.a)}" target="${esc(e.b)}"><data key="w">${e.w}</data></edge>`).join("");
            download(
                `<?xml version="1.0" encoding="UTF-8"?>\n<graphml xmlns="http://graphml.graphdrawing.org/xmlns">${keys}<graph edgedefault="undirected">${nodeXml}${edgeXml}</graph></graphml>`,
                "quantum-graph.graphml",
                "application/xml"
            );
        }
    }

    function bind() {
        const view = () => QE.graphView;
        QE.actions.register({
            "graph-focus": (el) => view().focus(el.dataset.k),
            "graph-open": () => view().open(graph.focus),
            "graph-path-from": () => view().setPathEnd("from"),
            "graph-path-to": () => view().setPathEnd("to"),
            "graph-path-clear": () => view().clearPath(),
            "graph-export": (el) => exportGraph(el.dataset.format)
        });
    }

    QE.graphPanel = Object.freeze({ render, exportGraph, bind });
})();
