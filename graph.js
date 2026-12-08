(() => {
    const graph = {
        source: "related",
        minShared: 2,
        colorAxis: "category",
        scope: "deck",
        confidence: "",
        hardwareEvidence: "",
        hide: false,
        positions: new Map(),
        view: { x: 0, y: 0, width: 1000, height: 640 },
        selected: null,
        from: null,
        to: null,
        nodes: [],
        edges: [],
        layoutNodes: [],
        layoutEdges: [],
        frame: 0,
        alpha: 0,
        hasFitted: false
    };
    const esc = (value) => String(value ?? "").replace(/[&<>"]/g, (char) => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;"
    })[char]);
    const pair = (a, b) => a < b ? `${a}|${b}` : `${b}|${a}`;
    const tagsFor = (card, axes) => new Set(
        axes.map(([key]) => card[key] ? `${key}::${card[key]}` : null).filter(Boolean)
    );

    function setViewBox() {
        const svg = graph.svg;
        if (svg) svg.setAttribute("viewBox", `${graph.view.x} ${graph.view.y} ${graph.view.width} ${graph.view.height}`);
    }

    function zoom(factor) {
        const { x, y, width, height } = graph.view;
        const cx = x + width / 2;
        const cy = y + height / 2;
        graph.view.width *= factor;
        graph.view.height *= factor;
        graph.view.x = cx - graph.view.width / 2;
        graph.view.y = cy - graph.view.height / 2;
        setViewBox();
    }

    function fit() {
        if (!graph.layoutNodes.length) {
            graph.view = { x: 0, y: 0, width: 1000, height: 640 };
            setViewBox();
            return;
        }
        const xs = graph.layoutNodes.map((node) => node.x);
        const ys = graph.layoutNodes.map((node) => node.y);
        const x0 = Math.min(...xs) - 65;
        const x1 = Math.max(...xs) + 65;
        const y0 = Math.min(...ys) - 65;
        const y1 = Math.max(...ys) + 65;
        let width = Math.max(130, x1 - x0);
        let height = Math.max(100, y1 - y0);
        const aspect = 1000 / 640;
        if (width / height < aspect) width = height * aspect;
        else height = width / aspect;
        graph.view = { x: (x0 + x1 - width) / 2, y: (y0 + y1 - height) / 2, width, height };
        setViewBox();
    }

    function updatePositions() {
        if (!graph.svg) return;
        graph.layoutEdges.forEach((edge) => {
            graph.svg.querySelectorAll(`[data-edge="${CSS.escape(edge.key)}"]`).forEach((line) => {
                line.setAttribute("x1", edge.from.x);
                line.setAttribute("y1", edge.from.y);
                line.setAttribute("x2", edge.to.x);
                line.setAttribute("y2", edge.to.y);
            });
        });
        graph.layoutNodes.forEach((node) => {
            const element = graph.svg.querySelector(`[data-node="${CSS.escape(node.key)}"]`);
            if (element) element.setAttribute("transform", `translate(${node.x},${node.y})`);
        });
    }

    function tick() {
        graph.frame = 0;
        const nodes = graph.layoutNodes;
        if (!nodes.length) return;
        const alpha = graph.alpha;
        nodes.forEach((node) => { node.fx = 0; node.fy = 0; });
        for (let i = 0; i < nodes.length; i += 1) {
            const a = nodes[i];
            for (let j = i + 1; j < nodes.length; j += 1) {
                const b = nodes[j];
                let dx = a.x - b.x;
                let dy = a.y - b.y;
                let d2 = dx * dx + dy * dy;
                if (d2 > 160000) continue;
                if (d2 < 1) {
                    dx = Math.random() - 0.5;
                    dy = Math.random() - 0.5;
                    d2 = 1;
                }
                const d = Math.sqrt(d2);
                const force = 2200 / d2;
                a.fx += force * dx / d;
                a.fy += force * dy / d;
                b.fx -= force * dx / d;
                b.fy -= force * dy / d;
            }
        }
        graph.layoutEdges.forEach((edge) => {
            const dx = edge.to.x - edge.from.x;
            const dy = edge.to.y - edge.from.y;
            const d = Math.sqrt(dx * dx + dy * dy) || 1;
            const force = (d - 125 / Math.sqrt(edge.weight)) * 0.025 * Math.min(edge.weight, 3);
            edge.from.fx += force * dx / d;
            edge.from.fy += force * dy / d;
            edge.to.fx -= force * dx / d;
            edge.to.fy -= force * dy / d;
        });
        nodes.forEach((node) => {
            node.fx += (500 - node.x) * 0.003;
            node.fy += (320 - node.y) * 0.003;
            if (node.fixed) return;
            node.vx = Math.max(-22, Math.min(22, (node.vx + node.fx) * 0.72));
            node.vy = Math.max(-22, Math.min(22, (node.vy + node.fy) * 0.72));
            node.x = Math.max(35, Math.min(965, node.x + node.vx * alpha));
            node.y = Math.max(35, Math.min(605, node.y + node.vy * alpha));
            graph.positions.set(node.key, { x: node.x, y: node.y });
        });
        graph.alpha *= 0.985;
        updatePositions();
        if (graph.alpha > 0.02) graph.frame = requestAnimationFrame(tick);
        else graph.alpha = 0;
    }

    function restart(alpha = 0.7) {
        graph.alpha = Math.max(graph.alpha, alpha);
        if (!graph.frame) graph.frame = requestAnimationFrame(tick);
    }

    function makeEdges(nodes) {
        const byDeckId = new Map(nodes.map((node) => [`${node.deckId}::${node.card.id}`, node]));
        const edgeMap = new Map();
        const add = (a, b, weight, type, sharedTags = []) => {
            if (a.key === b.key) return;
            const key = pair(a.key, b.key);
            let edge = edgeMap.get(key);
            if (!edge) {
                edge = {
                    key,
                    from: a.key < b.key ? a : b,
                    to: a.key < b.key ? b : a,
                    weight: 0,
                    types: new Set(),
                    relatedLinks: new Map(),
                    sharedTags: new Set()
                };
                edgeMap.set(key, edge);
            }
            edge.weight += weight;
            edge.types.add(type);
            if (type === "related") edge.relatedLinks.set(`${a.key}\u0000${b.key}`, { from: a, to: b });
            sharedTags.forEach((tag) => edge.sharedTags.add(tag));
        };
        if (graph.source !== "shared") {
            nodes.forEach((node) => {
                (node.card.related || []).forEach((id) => {
                    let match = byDeckId.get(`${node.deckId}::${id}`);
                    if (!match && graph.scope === "all") {
                        const matches = nodes.filter((candidate) => candidate.card.id === id);
                        if (matches.length === 1) [match] = matches;
                    }
                    if (match) add(node, match, 1, "related");
                });
            });
        }
        if (graph.source !== "related") {
            for (let i = 0; i < nodes.length; i += 1) {
                for (let j = i + 1; j < nodes.length; j += 1) {
                    const sharedTags = [...nodes[i].tags].filter((tag) => nodes[j].tags.has(tag));
                    if (sharedTags.length >= graph.minShared) {
                        add(nodes[i], nodes[j], sharedTags.length, "shared", sharedTags);
                    }
                }
            }
        }
        return [...edgeMap.values()];
    }

    function edgeExplanation(edge) {
        const details = [];
        if (edge.relatedLinks.size) {
            const links = [...edge.relatedLinks.values()]
                .map(({ from, to }) => `${from.card.name} → ${to.card.name}`);
            details.push(`Related link${links.length === 1 ? "" : "s"}: ${links.join("; ")}`);
        }
        if (edge.sharedTags.size) {
            const labels = new Map(graph.options.axes.map(([key, label]) => [key, label]));
            const tags = [...edge.sharedTags].sort().map((tag) => {
                const separator = tag.indexOf("::");
                const axis = tag.slice(0, separator);
                return `${labels.get(axis) ?? axis}: ${tag.slice(separator + 2)}`;
            });
            details.push(`Shared classification${tags.length === 1 ? "" : "s"}: ${tags.join("; ")}`);
        }
        return details.join(" · ");
    }

    function statsFor(nodes, edges) {
        const adjacency = new Map(nodes.map((node) => [node.key, new Set()]));
        edges.forEach(({ from, to }) => {
            adjacency.get(from.key)?.add(to.key);
            adjacency.get(to.key)?.add(from.key);
        });
        const seen = new Set();
        const components = [];
        nodes.forEach((node) => {
            if (seen.has(node.key)) return;
            const queue = [node.key];
            const component = [];
            seen.add(node.key);
            while (queue.length) {
                const key = queue.pop();
                component.push(key);
                adjacency.get(key).forEach((next) => {
                    if (!seen.has(next)) {
                        seen.add(next);
                        queue.push(next);
                    }
                });
            }
            components.push(component);
        });
        components.sort((left, right) => right.length - left.length);
        const bigEnough = nodes.length <= 400;
        let diameter = null;
        const betweenness = new Map(nodes.map((node) => [node.key, 0]));
        if (bigEnough) {
            diameter = 0;
            const largestComponent = components[0] || [];
            largestComponent.forEach((start) => {
                const distances = new Map([[start, 0]]);
                const queue = [start];
                while (queue.length) {
                    const key = queue.shift();
                    adjacency.get(key).forEach((next) => {
                        if (!distances.has(next)) {
                            distances.set(next, distances.get(key) + 1);
                            queue.push(next);
                        }
                    });
                }
                distances.forEach((distance) => { diameter = Math.max(diameter, distance); });
            });
            nodes.forEach((source) => {
                const stack = [];
                const predecessors = new Map(nodes.map((node) => [node.key, []]));
                const paths = new Map(nodes.map((node) => [node.key, 0]));
                const distances = new Map(nodes.map((node) => [node.key, -1]));
                const queue = [source.key];
                paths.set(source.key, 1);
                distances.set(source.key, 0);
                while (queue.length) {
                    const current = queue.shift();
                    stack.push(current);
                    adjacency.get(current).forEach((next) => {
                        if (distances.get(next) < 0) {
                            distances.set(next, distances.get(current) + 1);
                            queue.push(next);
                        }
                        if (distances.get(next) === distances.get(current) + 1) {
                            paths.set(next, paths.get(next) + paths.get(current));
                            predecessors.get(next).push(current);
                        }
                    });
                }
                const dependency = new Map(nodes.map((node) => [node.key, 0]));
                while (stack.length) {
                    const target = stack.pop();
                    predecessors.get(target).forEach((previous) => {
                        dependency.set(previous, dependency.get(previous) +
                            paths.get(previous) / paths.get(target) * (1 + dependency.get(target)));
                    });
                    if (target !== source.key) {
                        betweenness.set(target, betweenness.get(target) + dependency.get(target));
                    }
                }
            });
            betweenness.forEach((value, key) => betweenness.set(key, value / 2));
        }
        return {
            components: components.length,
            largest: components[0]?.length || 0,
            isolated: [...adjacency.values()].filter((neighbors) => !neighbors.size).length,
            density: nodes.length > 1 ? 2 * edges.length / (nodes.length * (nodes.length - 1)) : 0,
            averageDegree: nodes.length ? 2 * edges.length / nodes.length : 0,
            diameter,
            betweenness,
            centralityAvailable: bigEnough
        };
    }

    function findPath() {
        if (!graph.from || !graph.to) return null;
        if (!graph.adjacency?.has(graph.from) || !graph.adjacency.has(graph.to)) return [];
        const previous = new Map([[graph.from, null]]);
        const queue = [graph.from];
        while (queue.length) {
            const key = queue.shift();
            if (key === graph.to) break;
            graph.adjacency.get(key).forEach((next) => {
                if (!previous.has(next)) {
                    previous.set(next, key);
                    queue.push(next);
                }
            });
        }
        if (!previous.has(graph.to)) return [];
        const path = [];
        for (let key = graph.to; key != null; key = previous.get(key)) path.unshift(key);
        return path;
    }

    function graphPathText() {
        const path = findPath();
        if (path === null) return "Choose start and end nodes to find a shortest path.";
        if (!path.length) return "No path between the selected nodes.";
        const byKey = new Map(graph.nodes.map((node) => [node.key, node]));
        return `Shortest path (${path.length - 1} hops): ${path.map((key) => esc(byKey.get(key)?.card.name ?? key)).join(" → ")}`;
    }

    function color(value, values) {
        const index = values.indexOf(value);
        if (index < 0) return "#888";
        return `hsl(${Math.round((210 + index * 360 / Math.max(1, values.length)) % 360)} 65% 52%)`;
    }

    function renderSide(side, stats, options, metricNodes, metricEdges) {
        const selected = metricNodes.find((node) => node.key === graph.selected);
        const matches = graph.nodes.filter((node) => node.matches).length;
        const details = selected ? [
            ["Year", selected.card.year],
            ["Confidence", selected.card.confidence],
            ["Evidence basis", selected.card.evidence_basis],
            ["Hardware regime", selected.card.hardware_regime],
            ["Hardware evidence level", selected.card.hardware?.evidence_max]
        ].filter(([, value]) => value != null && value !== "") : [];
        side.innerHTML = `${selected
            ? `<h3>${esc(selected.card.name)}</h3>
                <p>
                    ${esc(selected.deckName)} · ${selected.degree} connections
                </p>
                ${details.length ? `<ul>
                    ${details.map(([label, value]) => `
                    <li><strong>${esc(label)}:</strong> ${esc(value)}</li>`).join("")}
                </ul>` : ""}
                <button type="button" data-open>Open card</button>
                <button type="button" data-path-from>Path from</button>
                <button type="button" data-path-to>Path to</button>`
            : "<p>Click a node to select it; double-click a node to open its card.</p>"}
            <h3>Graph metrics</h3>
            <ul>
                <li>${metricNodes.length} nodes · ${metricEdges.length} edges</li>
                <li>${stats.components} components (largest ${stats.largest})</li>
                <li>${stats.isolated} isolated nodes</li>
                <li>${matches} cards pass the active filters</li>
                <li>Density ${(stats.density * 100).toFixed(1)}% · average degree ${stats.averageDegree.toFixed(2)}</li>
                <li>Largest-component diameter ${stats.diameter == null ? "skipped for large graph" : stats.diameter}</li>
            </ul>
            <h3>Highest betweenness</h3>${stats.centralityAvailable
                ? `<ol>${metricNodes.filter((node) => stats.betweenness.get(node.key) > 0)
                    .sort((a, b) => stats.betweenness.get(b.key) - stats.betweenness.get(a.key))
                    .slice(0, 5).map((node) => `<li>${esc(node.card.name)} (${stats.betweenness.get(node.key).toFixed(1)})</li>`).join("") || "<li>None</li>"}</ol>`
                : "<p>Skipped for large graph.</p>"}
            <h3>Shortest path</h3>
            <p>${graphPathText()}</p>
            ${(graph.from || graph.to) ? '<button type="button" data-clear-path>Clear path</button>' : ""}
            <h3>Legend · click to stage a filter</h3><div class="qc-graph-legend">${graph.values.map((value) => {
                const tag = `${graph.colorAxis}::${value}`;
                return `<button type="button" data-tag="${esc(tag)}"><svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><circle cx="6" cy="6" r="5" fill="${color(value, graph.values)}"></circle></svg> ${esc(value)}</button>`;
            }).join("")}</div>`;
        side.querySelector("[data-open]")?.addEventListener("click", () => options.onOpen?.(selected.deckId, selected.card.id));
        side.querySelector("[data-path-from]")?.addEventListener("click", () => {
            graph.from = selected.key;
            render(graph.target, options);
        });
        side.querySelector("[data-path-to]")?.addEventListener("click", () => {
            graph.to = selected.key;
            render(graph.target, options);
        });
        side.querySelector("[data-clear-path]")?.addEventListener("click", () => {
            graph.from = null;
            graph.to = null;
            render(graph.target, options);
        });
        side.querySelectorAll("[data-tag]").forEach((button) => {
            button.addEventListener("click", () => options.toggleTag(button.dataset.tag));
        });
    }

    function downloadEdges() {
        const format = prompt("Export graph as csv, graphml, or dot:", "csv")?.trim().toLowerCase();
        if (!format) return;
        if (!["csv", "graphml", "dot"].includes(format)) {
            alert("Choose csv, graphml, or dot.");
            return;
        }
        const quote = (value) => {
            const text = String(value ?? "");
            return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
        };
        let content;
        let mime;
        if (format === "csv") {
            const rows = [["source", "target", "weight", "type"]];
            graph.layoutEdges.forEach((edge) => rows.push([
                edge.from.card.id, edge.to.card.id, edge.weight, [...edge.types].join("+")
            ]));
            content = rows.map((row) => row.map(quote).join(",")).join("\r\n");
            mime = "text/csv";
        } else if (format === "dot") {
            const safe = (value) => String(value).replace(/\\/g, "\\\\").replace(/"/g, '\\"');
            content = `graph quantum {\n${graph.layoutNodes.map((node) => `  "${safe(node.key)}" [label="${safe(node.card.name)}"];`).join("\n")}\n${graph.layoutEdges.map((edge) => `  "${safe(edge.from.key)}" -- "${safe(edge.to.key)}" [weight=${edge.weight}];`).join("\n")}\n}\n`;
            mime = "text/vnd.graphviz";
        } else {
            content = `<?xml version="1.0" encoding="UTF-8"?>\n<graphml xmlns="http://graphml.graphdrawing.org/xmlns"><key id="name" for="node" attr.name="name" attr.type="string"/><key id="weight" for="edge" attr.name="weight" attr.type="double"/><graph edgedefault="undirected">${graph.layoutNodes.map((node) => `<node id="${esc(node.key)}"><data key="name">${esc(node.card.name)}</data></node>`).join("")}${graph.layoutEdges.map((edge) => `<edge source="${esc(edge.from.key)}" target="${esc(edge.to.key)}"><data key="weight">${edge.weight}</data></edge>`).join("")}</graph></graphml>`;
            mime = "application/xml";
        }
        const blob = new Blob([content], { type: `${mime};charset=utf-8` });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = `quantum-graph.${format}`;
        link.click();
        URL.revokeObjectURL(url);
    }

    function render(target, options) {
        if (!target) return;
        const x = window.scrollX;
        const y = window.scrollY;
        const sideScrollTop = target.querySelector(".qc-graph-side")?.scrollTop ?? 0;
        const scrollable = [target, target.parentElement, target.closest("main")]
            .filter(Boolean)
            .map((element) => [element, element.scrollLeft, element.scrollTop]);
        renderContent(target, options);
        window.scrollTo(x, y);
        requestAnimationFrame(() => {
            window.scrollTo(x, y);
            scrollable.forEach(([element, left, top]) => {
                if (element.isConnected) {
                    element.scrollLeft = left;
                    element.scrollTop = top;
                }
            });
            const side = target.querySelector(".qc-graph-side");
            if (side) side.scrollTop = sideScrollTop;
        });
    }

    function renderContent(target, options) {
        if (!target) return;
        if (graph.frame) cancelAnimationFrame(graph.frame);
        graph.frame = 0;
        graph.options = options;
        graph.target = target;
        const groups = graph.scope === "all" ? options.groups : options.groups.slice(0, 1);
        graph.nodes = groups.flatMap((group) => group.cards.map((card, index) => {
            const key = `${group.id}::${card.id}`;
            const position = graph.positions.get(key);
            const hash = [...key].reduce((value, char) => ((value * 33) ^ char.charCodeAt(0)) >>> 0, 2166136261);
            const angle = index * 2.399963229728653 + hash % 360 * Math.PI / 180;
            const radius = Math.sqrt(index + 1);
            return {
                key, deckId: group.id, deckName: group.name, card,
                tags: tagsFor(card, options.axes),
                matches: options.matches(card),
                x: position?.x ?? 500 + Math.cos(angle) * radius * 70,
                y: position?.y ?? 320 + Math.sin(angle) * radius * 55,
                vx: 0, vy: 0, degree: 0
            };
        }));
        const allCards = options.groups.flatMap((group) => group.cards);
        const unspecified = "__unspecified__";
        const filterOptions = (getValue, selected) => {
            const values = [...new Set(allCards
                .map(getValue)
                .filter((value) => value != null && value !== "")
                .map(String))].sort();
            if (selected && selected !== unspecified && !values.includes(selected)) values.push(selected);
            return `<option value="" ${selected === "" ? "selected" : ""}>Any</option>
                ${values.map((value) => `<option value="${esc(value)}" ${selected === value ? "selected" : ""}>${esc(value)}</option>`).join("")}
                <option value="${unspecified}" ${selected === unspecified ? "selected" : ""}>Not specified</option>`;
        };
        const matchesFilter = (value, selected) => !selected ||
            (selected === unspecified ? value == null || value === "" : String(value) === selected);
        const passesGraphFilters = (node) =>
            matchesFilter(node.card.confidence, graph.confidence) &&
            matchesFilter(node.card.hardware?.evidence_max, graph.hardwareEvidence);
        const graphFiltersActive = Boolean(graph.confidence || graph.hardwareEvidence);
        graph.edges = makeEdges(graph.nodes);
        const nodesByKey = new Map(graph.nodes.map((node) => [node.key, node]));
        graph.edges.forEach((edge) => {
            edge.from = nodesByKey.get(edge.from.key);
            edge.to = nodesByKey.get(edge.to.key);
        });
        const adjacency = new Map(graph.nodes.map((node) => [node.key, new Set()]));
        graph.edges.forEach((edge) => {
            adjacency.get(edge.from.key).add(edge.to.key);
            adjacency.get(edge.to.key).add(edge.from.key);
        });
        graph.adjacency = adjacency;
        graph.nodes.forEach((node) => { node.degree = adjacency.get(node.key).size; });
        const drawnNodes = graph.nodes.filter((node) =>
            passesGraphFilters(node) && (!graph.hide || node.matches)
        );
        const visibleKeys = new Set(drawnNodes.map((node) => node.key));
        const drawnEdges = graph.edges.filter((edge) => visibleKeys.has(edge.from.key) && visibleKeys.has(edge.to.key));
        const visibleAdjacency = new Map(drawnNodes.map((node) => [node.key, new Set()]));
        drawnEdges.forEach((edge) => {
            visibleAdjacency.get(edge.from.key).add(edge.to.key);
            visibleAdjacency.get(edge.to.key).add(edge.from.key);
        });
        drawnNodes.forEach((node) => {
            node.degree = (graph.hide || graphFiltersActive ? visibleAdjacency : adjacency).get(node.key).size;
        });
        graph.layoutNodes = drawnNodes;
        graph.layoutEdges = drawnEdges;
        graph.adjacency = graph.hide || graphFiltersActive ? visibleAdjacency : adjacency;
        const metricNodes = graph.hide || graphFiltersActive ? drawnNodes : graph.nodes;
        const metricEdges = graph.hide || graphFiltersActive ? drawnEdges : graph.edges;
        const stats = statsFor(metricNodes, metricEdges);
        graph.values = [...new Set(graph.nodes.map((node) => node.card[graph.colorAxis]).filter(Boolean))].sort();
        target.innerHTML = `
            <div class="qc-graph-tools">
                <label>Edges <select data-source><option value="related">Related links</option><option value="shared">Shared classifications</option><option value="both">Both</option></select></label>
                <label>Minimum shared values <input data-min type="number" min="1" max="8" value="${graph.minShared}"></label>
                <label>Colour by <select data-color>${options.axes.map(([key, label]) => `<option value="${key}">${label}</option>`).join("")}</select></label>
                <label>Scope <select data-scope><option value="deck">This deck</option><option value="all">All decks</option></select></label>
                <label>Confidence <select data-confidence>${filterOptions((card) => card.confidence, graph.confidence)}</select></label>
                <label>Hardware evidence <select data-hardware-evidence>${filterOptions((card) => card.hardware?.evidence_max, graph.hardwareEvidence)}</select></label>
                <label>
                    <input data-hide type="checkbox" ${graph.hide ? "checked" : ""}> 
                    Hide non-matching
                </label>
                <button type="button" data-fit>Fit view</button><button type="button" data-out aria-label="Zoom out">−</button>
                <button type="button" data-in aria-label="Zoom in">+</button><button type="button" data-layout>Re-layout</button>
                <button type="button" data-export>Export edges CSV</button>
            </div>
            <p aria-live="polite">${drawnNodes.length} of ${graph.nodes.length} cards shown; ${graph.nodes.filter((node) => node.matches).length} pass active card filters${graph.hide ? " (other card-filter mismatches hidden)" : " (other card-filter mismatches dimmed)"}</p>
            <div class="qc-graph-layout"><svg class="qc-graph-svg" viewBox="0 0 1000 640" role="img" aria-label="Graph of quantum algorithm cards"></svg><aside class="qc-graph-side"></aside></div>
        `;
        graph.svg = target.querySelector(".qc-graph-svg");
        const path = findPath();
        const pathEdges = new Set(path?.slice(1).map((key, index) => pair(path[index], key)) || []);
        graph.svg.innerHTML = `
            <g>${drawnEdges.map((edge) => {
                const explanation = esc(edgeExplanation(edge));
                return `<line data-edge="${esc(edge.key)}" tabindex="0" role="img" aria-label="${explanation}" aria-describedby="qc-graph-edge-tooltip" stroke="currentColor" stroke-opacity=".55" stroke-width="${pathEdges.has(edge.key) ? 3 : 1 + Math.min(edge.weight, 4) * .5}" ${edge.types.has("related") ? "" : 'stroke-dasharray="4 3"'}/>`;
            }).join("")}</g>
            <g>${drawnNodes.map((node) => `<g class="qc-graph-node" data-node="${esc(node.key)}" transform="translate(${node.x},${node.y})" opacity="${node.matches ? 1 : .16}">
                <circle r="${6 + Math.min(10, node.degree * 1.2)}" fill="${color(node.card[graph.colorAxis], graph.values)}" stroke="currentColor" stroke-width="1.5"></circle>
                <text y="${19 + Math.min(10, node.degree * 1.2)}" text-anchor="middle" font-size="11" fill="currentColor" display="${graph.nodes.length <= 45 || node.key === graph.selected ? "inline" : "none"}" pointer-events="none" paint-order="stroke" stroke="Canvas" stroke-width="3">${esc(node.card.name)}</text>
            </g>`).join("")}</g>`;

        let edgeTooltip = document.getElementById("qc-graph-edge-tooltip");
        if (!edgeTooltip) {
            edgeTooltip = document.createElement("div");
            edgeTooltip.id = "qc-graph-edge-tooltip";
            edgeTooltip.setAttribute("role", "tooltip");
            document.body.append(edgeTooltip);
        }
        edgeTooltip.hidden = true;
        Object.assign(edgeTooltip.style, {
            position: "fixed",
            zIndex: "10",
            maxWidth: "min(22rem, calc(100vw - 1rem))",
            padding: "0.5rem 0.65rem",
            border: "1px solid CanvasText",
            borderRadius: "0.3rem",
            background: "Canvas",
            color: "CanvasText",
            boxShadow: "0 2px 8px #0005",
            pointerEvents: "none"
        });
        const hideEdgeTooltip = () => { edgeTooltip.hidden = true; };
        const showEdgeTooltip = (edge, event, element) => {
            edgeTooltip.textContent = edgeExplanation(edge);
            edgeTooltip.hidden = false;
            const rect = element.getBoundingClientRect();
            const x = event?.clientX ?? rect.left + rect.width / 2;
            const y = event?.clientY ?? rect.top + rect.height / 2;
            edgeTooltip.style.left = `${Math.max(8, Math.min(x + 12, window.innerWidth - edgeTooltip.offsetWidth - 8))}px`;
            edgeTooltip.style.top = `${Math.max(8, Math.min(y + 12, window.innerHeight - edgeTooltip.offsetHeight - 8))}px`;
        };
        graph.svg.querySelectorAll("[data-edge]").forEach((element) => {
            const edge = drawnEdges.find((item) => item.key === element.dataset.edge);
            if (!edge) return;
            element.addEventListener("pointerdown", (event) => event.preventDefault());
            element.addEventListener("click", (event) => {
                event.preventDefault();
                event.stopPropagation();
            });
            element.addEventListener("focus", () => showEdgeTooltip(edge, null, element));
            element.addEventListener("blur", hideEdgeTooltip);
        });

        graph.svg.querySelectorAll("[data-node]").forEach((element) => {
            element.addEventListener("pointerdown", (event) => {
                const node = graph.nodes.find((item) => item.key === element.dataset.node);
                if (!node) return;
                graph.drag = node;
                graph.dragStart = { x: event.clientX, y: event.clientY };
                graph.svg.setPointerCapture(event.pointerId);
            });
            element.addEventListener("dblclick", () => {
                const node = graph.nodes.find((item) => item.key === element.dataset.node);
                if (node) options.onOpen?.(node.deckId, node.card.id);
            });
        });
        graph.svg.addEventListener("pointermove", (event) => {
            const point = graph.svg.createSVGPoint();
            point.x = event.clientX;
            point.y = event.clientY;
            const local = point.matrixTransform(graph.svg.getScreenCTM().inverse());
            if (!graph.drag) {
                if (event.target.closest?.("[data-node]")) {
                    hideEdgeTooltip();
                    return;
                }
                const rect = graph.svg.getBoundingClientRect();
                if (!rect.width || !rect.height) {
                    hideEdgeTooltip();
                    return;
                }
                const tolerance = 18 * Math.max(graph.view.width / rect.width, graph.view.height / rect.height);
                let nearest = null;
                let nearestDistance = Infinity;
                drawnEdges.forEach((edge) => {
                    const dx = edge.to.x - edge.from.x;
                    const dy = edge.to.y - edge.from.y;
                    const lengthSquared = dx * dx + dy * dy;
                    const ratio = lengthSquared
                        ? Math.max(0, Math.min(1, ((local.x - edge.from.x) * dx + (local.y - edge.from.y) * dy) / lengthSquared))
                        : 0;
                    const distance = Math.hypot(
                        local.x - (edge.from.x + ratio * dx),
                        local.y - (edge.from.y + ratio * dy)
                    );
                    if (distance < nearestDistance) {
                        nearest = edge;
                        nearestDistance = distance;
                    }
                });
                if (nearest && nearestDistance <= tolerance) showEdgeTooltip(nearest, event, graph.svg);
                else hideEdgeTooltip();
                return;
            }
            hideEdgeTooltip();
            if (Math.hypot(event.clientX - graph.dragStart.x, event.clientY - graph.dragStart.y) > 2) {
                graph.drag.fixed = true;
                graph.drag.x = local.x;
                graph.drag.y = local.y;
                updatePositions();
            }
        });
        graph.svg.addEventListener("pointerleave", hideEdgeTooltip);
        graph.svg.addEventListener("pointerup", () => {
            if (!graph.drag) return;
            graph.drag.fixed = false;
            graph.positions.set(graph.drag.key, { x: graph.drag.x, y: graph.drag.y });
            graph.selected = graph.drag.key;
            graph.drag = null;
            graph.svg.querySelectorAll("[data-node]").forEach((nodeElement) => {
                const label = nodeElement.querySelector("text");
                if (label) {
                    label.setAttribute(
                        "display",
                        graph.nodes.length <= 45 || nodeElement.dataset.node === graph.selected ? "inline" : "none"
                    );
                }
            });
            renderSide(target.querySelector(".qc-graph-side"), stats, options, metricNodes, metricEdges);
            restart(0.2);
        });
        graph.svg.addEventListener("pointercancel", () => {
            if (graph.drag) graph.drag.fixed = false;
            graph.drag = null;
        });

        const source = target.querySelector("[data-source]");
        const colorSelect = target.querySelector("[data-color]");
        const scope = target.querySelector("[data-scope]");
        source.value = graph.source;
        colorSelect.value = graph.colorAxis;
        scope.value = graph.scope;
        const confidence = target.querySelector("[data-confidence]");
        const hardwareEvidence = target.querySelector("[data-hardware-evidence]");
        confidence.value = graph.confidence;
        hardwareEvidence.value = graph.hardwareEvidence;
        source.onchange = (event) => { graph.source = event.target.value; render(target, options); };
        target.querySelector("[data-min]").onchange = (event) => {
            graph.minShared = Math.max(1, Number(event.target.value) || 1);
            render(target, options);
        };
        colorSelect.onchange = (event) => { graph.colorAxis = event.target.value; render(target, options); };
        confidence.onchange = (event) => { graph.confidence = event.target.value; render(target, options); };
        hardwareEvidence.onchange = (event) => { graph.hardwareEvidence = event.target.value; render(target, options); };
        scope.onchange = (event) => { graph.scope = event.target.value; graph.selected = null; render(target, options); };
        target.querySelector("[data-hide]").onchange = (event) => { graph.hide = event.target.checked; render(target, options); };
        target.querySelector("[data-fit]").onclick = fit;
        target.querySelector("[data-in]").onclick = () => zoom(0.8);
        target.querySelector("[data-out]").onclick = () => zoom(1.25);
        target.querySelector("[data-export]").onclick = downloadEdges;
        target.querySelector("[data-layout]").onclick = () => {
            graph.positions.clear();
            graph.selected = null;
            graph.hasFitted = false;
            render(target, options);
            fit();
        };
        if (!graph.hasFitted) {
            fit();
            graph.hasFitted = true;
        } else {
            setViewBox();
        }
        renderSide(target.querySelector(".qc-graph-side"), stats, options, metricNodes, metricEdges);
        updatePositions();
        restart();
    }

    window.QuantumGraph = { render };
})();