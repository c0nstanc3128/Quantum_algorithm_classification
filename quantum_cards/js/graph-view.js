/*
 * graph-view.js — "Graph" tab: controls, nodes / edges construction,
 * SVG rendering, legend, styling and pointer interactions.
 * Tags selected in the filters drive the graph.
 */
(() => {
    const QE = window.QuantumEditor;
    const { $, $$, esc } = QE.utils;
    const { AXES, MAIN_AXES, NONE } = QE.config;
    const state = QE.state;
    const { persist } = QE.store;
    const { axisLabel, axisValue, sortValues, colorFor, tagKey, cardTags, graphKey } = QE.model;
    const { pairKey, computeStats, shortestPath } = QE.graphAnalysis;
    const {
        WIDTH, HEIGHT, CENTER_X, CENTER_Y, aspect, setViewBox, zoomAt, zoomBy, positionElements, updateLabels, kick, fitView
    } = QE.graphLayout;

    const graph = state.graph;
    const filters = state.filters;

    /* ---------- Nodes ---------- */

    /* Every card in scope as a node; `m` = passes the filters */
    function allNodes() {
        const deckIndices = graph.scope === "all" ? state.data.decks.map((d, i) => i) : [state.data.active];
        const nodes = [];
        deckIndices.forEach((di) => state.data.decks[di].algorithms.forEach((a, idx) => nodes.push({
            k: graphKey(di, a.id),
            di,
            idx,
            id: a.id,
            name: a.name || a.id,
            a,
            tags: cardTags(a),
            /* "Shared tags" edges only use the 7 main axes: the per-platform
               evidence axes are mostly none_found and would link everything. */
            et: cardTags(a, MAIN_AXES),
            m: QE.filters.passes(a)
        })));
        return nodes;
    }

    /* ---------- Entry point from app.render() ---------- */

    function show() {
        if (graph.dirty || !$("#gsvg")) {
            graph.dirty = false;
            build();
            update();
        } else {
            applyStyle();
            QE.graphPanel.render();
        }
    }

    /* ---------- Controls + SVG skeleton (from <template id="tpl-graph">) ---------- */

    function build() {
        const pane = $("#pane");
        pane.replaceChildren($("#tpl-graph").content.cloneNode(true));

        const axisOptions = AXES.map(([k, l]) => `<option value="${k}">${l}</option>`).join("");
        ["#gcol", "#grng", "#ggrp"].forEach((id) => $(id).insertAdjacentHTML("beforeend", axisOptions));

        /* Options are collapsed by default below desktop width to leave room for the graph */
        const options = $("#gopts");
        options.open = graph.optionsOpen ?? QE.responsive.isWide();
        options.addEventListener("toggle", () => { graph.optionsOpen = options.open; });

        $("#gsrc").value = graph.src;
        $("#gmin").value = graph.min;
        $("#gcol").value = graph.color;
        $("#grng").value = graph.ring;
        $("#ggrp").value = graph.group;
        $("#glab").value = graph.labels;
        $("#gsco").value = graph.scope;
        $("#ghid").checked = graph.hide;

        const on = (id, type, handler) => $("#" + id).addEventListener(type, handler);
        const resetLayout = () => {
            graph.positions = {};
            graph.nodes = [];
        };

        on("gsrc", "change", (e) => { graph.src = e.target.value; update(); });
        on("gmin", "change", (e) => { graph.min = Math.max(1, +e.target.value || 1); update(); });
        on("gcol", "change", (e) => { graph.color = e.target.value; update(); });
        on("grng", "change", (e) => { graph.ring = e.target.value; update(); });
        on("ggrp", "change", (e) => { graph.group = e.target.value; resetLayout(); update(); setTimeout(fitView, 900); });
        on("glab", "change", (e) => { graph.labels = e.target.value; applyStyle(); });
        on("gsco", "change", (e) => { graph.scope = e.target.value; resetLayout(); build(); update(); QE.filters.refresh(); });
        on("ghid", "change", (e) => { graph.hide = e.target.checked; update(); });
        on("gclr", "click", QE.filters.clear);
        on("grst", "click", () => { resetLayout(); update(); setTimeout(fitView, 400); });
        on("gfit", "click", fitView);

        const svg = $("#gsvg");
        bindPointer(svg);
        resizeObserver.disconnect();
        resizeObserver.observe(svg);
        setViewBox();
    }

    /* When the canvas changes size (rotation, panels…): rescale, and refit unless the user zoomed */
    let resizeTimer = 0;
    const resizeObserver = new ResizeObserver(() => {
        setViewBox();
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(() => {
            if (!graph.userZoomed) fitView();
        }, 250);
    });

    /*
     * Mouse / touch: drag a node, pan the background, tap a bubble title,
     * pinch (two fingers) or wheel to zoom.
     */
    function bindPointer(svg) {
        const toSvgPoint = (clientX, clientY) => {
            const p = svg.createSVGPoint();
            p.x = clientX;
            p.y = clientY;
            return p.matrixTransform(svg.getScreenCTM().inverse());
        };
        /* Movement (in screen pixels) below which a press counts as a tap */
        const tapSlop = (e) => (e.pointerType === "touch" ? 10 : 4);

        const pointers = new Map();
        let pinch = null;
        let down = null;

        const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) || 1;

        function startPinch() {
            if (graph.drag) {
                graph.drag.fixed = false;
                graph.drag = null;
            }
            graph.pan = null;
            graph.clusterTag = null;
            graph.lastKey = null;
            const [a, b] = [...pointers.values()];
            pinch = { d: distance(a, b), view: { ...graph.view }, mid: toSvgPoint((a.x + b.x) / 2, (a.y + b.y) / 2) };
        }

        svg.addEventListener("pointerdown", (e) => {
            pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
            try {
                svg.setPointerCapture(e.pointerId);
            } catch (error) {
                /* Pointer already released (or synthetic): capture is optional. */
            }
            if (pointers.size === 2) {
                startPinch();
                return;
            }
            if (pointers.size > 2) return;

            down = { x: e.clientX, y: e.clientY };
            const nodeEl = e.target.closest("[data-k]");
            graph.moved = false;
            graph.clusterTag = e.target.closest("[data-ct]")?.dataset.ct || null;
            if (nodeEl) {
                graph.drag = graph.nodeMap.get(nodeEl.dataset.k);
                graph.lastKey = nodeEl.dataset.k;
            } else {
                graph.lastKey = null;
                graph.pan = { x: e.clientX, y: e.clientY, vx: graph.view.x, vy: graph.view.y };
            }
        });

        svg.addEventListener("pointermove", (e) => {
            if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

            if (pinch) {
                if (pointers.size < 2) return;
                const [a, b] = [...pointers.values()];
                zoomAt(pinch.mid.x, pinch.mid.y, pinch.d / distance(a, b), pinch.view);
                return;
            }
            if (!down) return;
            const travelled = Math.hypot(e.clientX - down.x, e.clientY - down.y);

            if (graph.drag) {
                if (graph.moved || travelled > tapSlop(e)) {
                    const p = toSvgPoint(e.clientX, e.clientY);
                    graph.moved = true;
                    graph.drag.x = p.x;
                    graph.drag.y = p.y;
                    graph.drag.fixed = true;
                    kick(0.4);
                    positionElements();
                }
            } else if (graph.pan && (graph.moved || travelled > tapSlop(e))) {
                graph.moved = true;
                graph.userZoomed = true;
                const rect = svg.getBoundingClientRect();
                const v = graph.view;
                /* With preserveAspectRatio "meet", one screen pixel = the larger of both ratios */
                const unitsPerPixel = Math.max(v.w / rect.width, v.h / rect.height);
                v.x = graph.pan.vx - (e.clientX - graph.pan.x) * unitsPerPixel;
                v.y = graph.pan.vy - (e.clientY - graph.pan.y) * unitsPerPixel;
                setViewBox();
            }
        });

        function release(e) {
            pointers.delete(e.pointerId);
            if (pinch) {
                /* Wait until every finger is lifted before handling new gestures */
                if (pointers.size === 0) pinch = null;
                down = null;
                return;
            }
            if (!down) return;
            const tap = e.type === "pointerup" && !graph.moved;

            if (graph.drag) {
                const key = graph.drag.k;
                graph.drag.fixed = false;
                graph.drag = null;
                if (tap) focus(key);
            } else if (graph.pan && graph.clusterTag && tap) {
                QE.filters.toggleTag(graph.clusterTag);
            }
            graph.pan = null;
            graph.clusterTag = null;
            down = null;
        }

        svg.addEventListener("pointerup", release);
        svg.addEventListener("pointercancel", release);

        svg.addEventListener("dblclick", () => {
            if (graph.lastKey) open(graph.lastKey);
        });

        svg.addEventListener("wheel", (e) => {
            e.preventDefault();
            const p = toSvgPoint(e.clientX, e.clientY);
            zoomAt(p.x, p.y, e.deltaY > 0 ? 1.12 : 0.89);
        }, { passive: false });
    }

    /* ---------- Graph construction ---------- */

    function buildEdges(all, visible) {
        const byKey = new Map(all.map((n) => [n.k, n]));
        const visibleKeys = new Set(visible.map((n) => n.k));
        const selected = filters.tags.size ? filters.tags : null;
        const edgeMap = new Map();
        let broken = 0;

        const addEdge = (a, b, weight, type) => {
            if (a === b) return;
            const key = pairKey(a, b);
            let edge = edgeMap.get(key);
            if (!edge) edgeMap.set(key, (edge = { a: a < b ? a : b, b: a < b ? b : a, w: 0, t: new Set() }));
            edge.w += weight;
            edge.t.add(type);
        };

        /* Related links */
        for (const n of all) {
            for (const relatedId of n.a.related || []) {
                const target = byKey.get(graphKey(n.di, relatedId)) ||
                    (graph.scope === "all" ? all.find((x) => x.id === relatedId) : null);
                if (!target) {
                    broken++;
                    continue;
                }
                if (graph.src !== "tag" && visibleKeys.has(n.k) && visibleKeys.has(target.k)) addEdge(n.k, target.k, 1, "related");
            }
        }

        /* Shared tags (only the selected tags when some are selected) */
        if (graph.src !== "rel") {
            const needed = Math.min(graph.min, selected ? selected.size : MAIN_AXES.length);
            for (let i = 0; i < visible.length; i++) {
                for (let j = i + 1; j < visible.length; j++) {
                    const ti = selected ? visible[i].tags : visible[i].et;
                    const tj = selected ? visible[j].tags : visible[j].et;
                    let shared = 0;
                    for (const t of ti) if ((!selected || selected.has(t)) && tj.has(t)) shared++;
                    if (shared >= needed && shared > 0) addEdge(visible[i].k, visible[j].k, shared, "tags");
                }
            }
        }

        return { edges: [...edgeMap.values()], broken };
    }

    /* One anchor per value of the "Group by" axis: rows of bubbles sized by their
       count, wrapped to a roughly 16:10 block centred on the drawing area. */
    function layoutClusters(visible) {
        graph.clusters = new Map();
        if (!graph.group) {
            visible.forEach((n) => { n.gv = null; });
            return;
        }
        const counts = new Map();
        visible.forEach((n) => {
            n.gv = axisValue(n.a, graph.group) ?? NONE;
            counts.set(n.gv, (counts.get(n.gv) || 0) + 1);
        });

        const keys = sortValues(graph.group, counts.keys());
        const size = (v) => 2 * (30 + 27 * Math.sqrt(counts.get(v))) + 70;
        /* Narrower rows on a portrait screen, so the block of bubbles matches its shape */
        const shape = Math.sqrt(aspect() / (WIDTH / HEIGHT));
        const lineWidth = Math.max(...keys.map(size), Math.sqrt(keys.reduce((s, v) => s + size(v) ** 2, 0)) * 1.35 * shape);

        const rows = [];
        let row = null;
        keys.forEach((v) => {
            if (!row || row.w + size(v) > lineWidth) {
                row = { w: 0, h: 0, items: [] };
                rows.push(row);
            }
            row.items.push(v);
            row.w += size(v);
            row.h = Math.max(row.h, size(v));
        });

        let y = CENTER_Y - rows.reduce((s, r) => s + r.h, 0) / 2;
        rows.forEach((r) => {
            let x = CENTER_X - r.w / 2;
            r.items.forEach((v) => {
                graph.clusters.set(v, { v, n: counts.get(v), x: x + size(v) / 2, y: y + r.h / 2 });
                x += size(v);
            });
            y += r.h;
        });
    }

    /* Keep previous positions; place new nodes near their cluster / the centre */
    function placeNodes(visible, adj) {
        visible.forEach((n) => {
            const previous = graph.positions[n.k];
            const cluster = graph.clusters.get(n.gv);
            const angle = Math.random() * 6.283;
            const radius = cluster ? 5 + Math.random() * 40 : 60 + Math.random() * 180;
            n.x = previous ? previous.x : (cluster ? cluster.x : CENTER_X) + Math.cos(angle) * radius;
            n.y = previous ? previous.y : (cluster ? cluster.y : CENTER_Y) + Math.sin(angle) * radius;
            n.vx = 0;
            n.vy = 0;
            n.deg = adj.get(n.k).size;
            n.r = 6 + Math.min(10, n.deg * 1.2);
        });
    }

    function update() {
        graph.nodes.forEach((n) => { graph.positions[n.k] = { x: n.x, y: n.y }; });

        const all = allNodes();
        const visible = all.filter((n) => !(graph.hide && QE.filters.isActive()) || n.m);
        const { edges, broken } = buildEdges(all, visible);

        const adj = new Map(visible.map((n) => [n.k, new Set()]));
        const nodeMap = new Map(visible.map((n) => [n.k, n]));
        edges.forEach((e) => {
            adj.get(e.a).add(e.b);
            adj.get(e.b).add(e.a);
        });

        layoutClusters(visible);
        placeNodes(visible, adj);
        edges.forEach((e) => {
            e.na = nodeMap.get(e.a);
            e.nb = nodeMap.get(e.b);
        });

        graph.colorValues = sortValues(graph.color, new Set(all.map((n) => axisValue(n.a, graph.color)).filter(Boolean)));
        graph.colorOf = (v) => colorFor(graph.color, v, graph.colorValues);
        graph.ringValues = graph.ring ? sortValues(graph.ring, new Set(all.map((n) => axisValue(n.a, graph.ring)).filter(Boolean))) : [];
        graph.ringOf = (v) => colorFor(graph.ring, v, graph.ringValues);

        Object.assign(graph, { all, nodes: visible, edges, adj, nodeMap, broken, stats: computeStats(visible, edges, adj) });

        updatePath();
        renderSvg();
        renderLegend();
        renderSummary();
        applyStyle();
        QE.graphPanel.render();
        positionElements();
        kick(0.8);
    }

    /* ---------- SVG ---------- */

    function tooltip(n) {
        return [
            n.name,
            "Colour · " + axisLabel(graph.color) + ": " + (axisValue(n.a, graph.color) ?? NONE),
            graph.ring ? "Ring · " + axisLabel(graph.ring) + ": " + (axisValue(n.a, graph.ring) ?? NONE) : "",
            graph.group ? "Group · " + axisLabel(graph.group) + ": " + n.gv : "",
            "links: " + n.deg
        ].filter(Boolean).join("\n");
    }

    function clusterHtml(c, groupValues) {
        const filterable = c.v !== NONE;
        return `<g><circle class="cluster-bg"/>` +
            `<text class="cluster-title${filterable ? " is-filter" : ""}" text-anchor="middle"${filterable ? ` data-ct="${esc(tagKey(graph.group, c.v))}"` : ""}>` +
            `<tspan fill="${colorFor(graph.group, c.v, groupValues)}">●</tspan> ${esc(c.v)} <tspan class="cluster-count">(${c.n})</tspan>` +
            `</text></g>`;
    }

    /* Short on-graph label: drop the trailing "(…)" and cut long names (full name in the tooltip / panel) */
    const MAX_LABEL_LENGTH = 26;
    function shortLabel(name) {
        const label = String(name).replace(/\s*\([^)]*\)\s*$/, "") || String(name);
        return label.length > MAX_LABEL_LENGTH ? label.slice(0, MAX_LABEL_LENGTH - 1).trimEnd() + "…" : label;
    }

    function nodeHtml(n) {
        n.label = shortLabel(n.name);
        const ringValue = graph.ring ? axisValue(n.a, graph.ring) : undefined;
        const ringColor = ringValue != null ? graph.ringOf(ringValue) : null;
        /* Gap between the node edge and the top of its label (used by graph-layout) */
        n.labelOffset = ringColor ? 6 : 2;
        /* The label must stay the last child: graph-layout toggles it */
        return `<g class="node" data-k="${esc(n.k)}">` +
            `<title>${esc(tooltip(n))}</title>` +
            `<circle class="hit" r="${n.r + 6}"/>` +
            (ringColor ? `<circle class="rg" r="${n.r + 3.5}" fill="none" stroke="${ringColor}" stroke-width="3.5"/>` : "") +
            `<circle class="nd" r="${n.r}" fill="${graph.colorOf(axisValue(n.a, graph.color))}" stroke="var(--pn)" stroke-width="1.5"/>` +
            `<text class="node-label" y="${n.r + n.labelOffset}" text-anchor="middle" dominant-baseline="hanging">${esc(n.label)}</text>` +
            `</g>`;
    }

    function renderSvg() {
        const svg = $("#gsvg");
        const groupValues = sortValues(graph.group, graph.clusters.keys());

        svg.innerHTML = graph.nodes.length
            ? `<g id="gclu">${[...graph.clusters.values()].map((c) => clusterHtml(c, groupValues)).join("")}</g>` +
              `<g>${graph.edges.map((e, i) => `<line data-e="${i}" stroke="var(--mu)"/>`).join("")}</g>` +
              `<g>${graph.nodes.map(nodeHtml).join("")}</g>`
            : `<text class="empty-graph" x="${CENTER_X}" y="${CENTER_Y}" text-anchor="middle">No nodes to show (select another deck or clear the tag filter)</text>`;

        graph.edgeEls = $$("line", svg);
        graph.nodeEls = $$("g[data-k]", svg);
        const clusterKeys = [...graph.clusters.keys()];
        graph.clusterEls = $$("#gclu > g", svg).map((g, i) => [clusterKeys[i], g.firstChild, g.lastChild]);
    }

    function renderLegend() {
        const row = (title, axis, values, colorOf, ring) => {
            if (!values.length) return "";
            const chips = values.map((v) => {
                const t = tagKey(axis, v);
                const swatch = ring ? `background:transparent;border:2.5px solid ${colorOf(v)}` : `background:${colorOf(v)}`;
                return `<button class="chip ${filters.tags.has(t) ? "on" : ""}" data-t="${esc(t)}"><span class="sw" style="${swatch}"></span>${esc(v)}</button>`;
            }).join("");
            return `<div class="gleg"><span class="hint">${title} · ${esc(axisLabel(axis))}: </span>${chips}</div>`;
        };

        $("#gleg").innerHTML =
            row("● Colour", graph.color, graph.colorValues, graph.colorOf) +
            (graph.ring ? row("◯ Ring", graph.ring, graph.ringValues, graph.ringOf, true) : "") +
            `<div class="gleg hint">Edges: solid = related link${graph.src !== "rel" ? ", dashed = shared tags" : ""}` +
            ` · node size = number of links` +
            (graph.group ? " · bubbles = " + esc(axisLabel(graph.group)) + " (click a bubble title to filter)" : "") +
            ` · click a legend chip to filter</div>`;
    }

    function renderSummary() {
        const summary = $("#gsum");
        /* The help sentence (no filter) is hidden on small screens, see responsive.css */
        summary.classList.toggle("is-help", !QE.filters.isActive());
        summary.innerHTML = QE.filters.isActive()
            ? `<b>${graph.all.filter((n) => n.m).length}</b> of ${graph.all.length} cards pass the filters${graph.hide ? " (others hidden)" : " (others dimmed)"} — set them in the <b>Filters</b> panel`
            : `${graph.all.length} cards · open <b>Filters</b> to select tags, year range, confidence… and watch the graph react`;
    }

    /* Opacity, strokes and labels depending on filters, focus and path */
    function applyStyle() {
        const focused = graph.focus && graph.nodeMap.get(graph.focus);
        const neighbours = focused ? graph.adj.get(focused.k) : null;
        const filtering = QE.filters.isActive();

        graph.nodes.forEach((n, i) => {
            const el = graph.nodeEls[i];
            if (!el) return;
            const isFocus = focused === n;
            const isNeighbour = neighbours && neighbours.has(n.k);
            const onPath = graph.pathNodes.has(n.k);

            let opacity = filtering && !n.m ? 0.15 : 1;
            if (focused && !isFocus && !isNeighbour && !onPath) opacity = Math.min(opacity, 0.35);
            el.style.opacity = opacity;

            const circle = el.querySelector(".nd");
            circle.setAttribute("stroke", isFocus || onPath ? "var(--ac)" : filtering && n.m ? "var(--tx)" : "var(--pn)");
            circle.setAttribute("stroke-width", isFocus || onPath ? 3.5 : filtering && n.m ? 2.5 : 1.5);

            /* Labels: 2 = always, 1 = if it fits without overlap (see graph-layout), 0 = hidden */
            if (isFocus || onPath) n.labelState = 2;
            else if (graph.labels === "none" || opacity <= 0.2) n.labelState = 0;
            else if (graph.labels === "all") n.labelState = 2;
            else if (focused && !isNeighbour) n.labelState = 0;
            else n.labelState = 1;
            /* Most useful labels first: neighbours of the selection, filter matches, hubs */
            n.labelPriority = (isNeighbour ? 1e6 : 0) + (filtering && n.m ? 1e5 : 0) + n.deg * 100 + n.r;
        });
        updateLabels();

        graph.edges.forEach((e, i) => {
            const line = graph.edgeEls[i];
            if (!line) return;
            const onPath = graph.pathEdges.has(pairKey(e.a, e.b));
            const incident = focused && (e.na === focused || e.nb === focused);
            const dimmed = filtering && !(e.na.m && e.nb.m);
            line.setAttribute("stroke", onPath || incident ? "var(--ac)" : "var(--mu)");
            line.setAttribute("stroke-width", onPath ? 4 : incident ? 2.5 : 1 + Math.min(e.w, 4) * 0.5);
            line.setAttribute("stroke-dasharray", e.t.has("related") ? "" : "4 3");
            line.style.opacity = dimmed ? 0.07 : onPath ? 1 : incident ? 0.9 : focused ? 0.2 : 0.4;
        });
    }

    /* ---------- Selection and shortest path ---------- */

    function updatePath() {
        graph.path = null;
        graph.pathNodes = new Set();
        graph.pathEdges = new Set();
        if (!graph.from || !graph.to || !graph.nodeMap.has(graph.from) || !graph.nodeMap.has(graph.to)) return;
        const path = shortestPath(graph.adj, graph.from, graph.to);
        graph.path = path;
        graph.pathNodes = new Set(path);
        for (let i = 1; i < path.length; i++) graph.pathEdges.add(pairKey(path[i - 1], path[i]));
    }

    function focus(key) {
        const node = graph.nodeMap.get(key);
        if (!node) return;
        graph.focus = key;
        if (node.di === state.data.active) state.cur = node.idx;
        /* Small screens: show the node details in the bottom sheet */
        if (QE.responsive.isCompact()) state.sheetOpen = true;
        QE.app.render();
    }

    /* Open the node's card in the Browse tab */
    function open(key) {
        const node = graph.nodeMap.get(key);
        if (!node) return;
        graph.on = false;
        state.data.active = node.di;
        state.cur = node.idx;
        $("#q").value = "";
        $("#cat").value = "";
        persist();
        QE.app.render();
    }

    /* which: "from" | "to" */
    function setPathEnd(which) {
        if (!graph.focus) return;
        graph[which] = graph.focus;
        updatePath();
        applyStyle();
        QE.graphPanel.render();
    }

    function clearPath() {
        graph.from = null;
        graph.to = null;
        updatePath();
        applyStyle();
        QE.graphPanel.render();
    }

    function bind() {
        QE.actions.register({
            "graph-zoom-in": () => zoomBy(0.8),
            "graph-zoom-out": () => zoomBy(1.25),
            "graph-fit": fitView
        });
    }

    QE.graphView = Object.freeze({ show, build, update, applyStyle, focus, open, setPathEnd, clearPath, bind });
})();
