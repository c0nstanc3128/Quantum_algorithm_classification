/*
 * graph-layout.js — force-directed simulation, element positioning,
 * SVG viewBox (pan / zoom / fit), node scale and label placement.
 */
(() => {
    const QE = window.QuantumEditor;
    const { $ } = QE.utils;
    const graph = QE.state.graph;

    /* Logical drawing area used for the initial layout */
    const WIDTH = 1000;
    const HEIGHT = 640;
    const CENTER_X = WIDTH / 2;
    const CENTER_Y = HEIGHT / 2;

    const MIN_VIEW_WIDTH = 120;
    const MAX_VIEW_WIDTH = 20000;

    /* Must match the base font sizes of .node-label / .cluster-title in css/graph.css */
    const LABEL_FONT = 11.5;
    const CLUSTER_FONT = 15;
    /* Approximate character width, as a fraction of the font size */
    const CHAR_WIDTH = 0.56;

    /* ---------- Screen size ---------- */

    function svgRect() {
        const svg = $("#gsvg");
        if (!svg) return null;
        const rect = svg.getBoundingClientRect();
        return rect.width && rect.height ? rect : null;
    }

    /* Width / height of the visible graph (portrait on phones) */
    const aspect = () => {
        const rect = svgRect();
        return rect ? rect.width / rect.height : WIDTH / HEIGHT;
    };

    const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

    /*
     * Zoomed out on a small screen, one graph unit is less than a pixel and
     * nodes / labels become unreadable. Both are scaled up from the
     * units-per-pixel ratio: labels a lot (near-constant text size on screen),
     * nodes moderately (so they do not cover each other).
     * CSS variables: --sl = label scale, --lr = label scale relative to its node.
     * Returns true when the node scale changed.
     */
    function updateScale() {
        const rect = svgRect();
        if (!rect) return false;
        const unitsPerPixel = Math.max(graph.view.w / rect.width, graph.view.h / rect.height);
        const nodeScale = clamp(unitsPerPixel * 0.35, 1, 2);
        const labelScale = clamp(unitsPerPixel * 0.8, 1, 5);
        const svg = $("#gsvg");
        svg.style.setProperty("--sl", labelScale.toFixed(3));
        svg.style.setProperty("--lr", (labelScale / nodeScale).toFixed(3));
        graph.labelScale = labelScale;
        if (Math.abs(nodeScale - graph.nodeScale) < 0.01) return false;
        graph.nodeScale = nodeScale;
        return true;
    }

    /* ---------- View box ---------- */

    function setViewBox() {
        const svg = $("#gsvg");
        if (!svg) return;
        const v = graph.view;
        svg.setAttribute("viewBox", `${v.x} ${v.y} ${v.w} ${v.h}`);
        if (updateScale()) positionElements();
        scheduleLabels();
    }

    /* Zoom by `factor` (> 1 = zoom out) keeping the point (x, y) fixed */
    function zoomAt(x, y, factor, base = graph.view) {
        const w = Math.min(MAX_VIEW_WIDTH, Math.max(MIN_VIEW_WIDTH, base.w * factor));
        const f = w / base.w;
        graph.view = { x: x - (x - base.x) * f, y: y - (y - base.y) * f, w, h: base.h * f };
        graph.userZoomed = true;
        setViewBox();
    }

    /* Zoom around the centre of the view (zoom buttons) */
    function zoomBy(factor) {
        const v = graph.view;
        zoomAt(v.x + v.w / 2, v.y + v.h / 2, factor);
    }

    /* ---------- Element positions ---------- */

    /* Move the SVG elements to the current node positions; resize group bubbles. */
    function positionElements() {
        if (!graph.edgeEls) return;
        const s = graph.nodeScale;
        graph.edges.forEach((e, i) => {
            const line = graph.edgeEls[i];
            if (!line) return;
            line.setAttribute("x1", e.na.x);
            line.setAttribute("y1", e.na.y);
            line.setAttribute("x2", e.nb.x);
            line.setAttribute("y2", e.nb.y);
        });
        graph.nodes.forEach((n, i) => graph.nodeEls[i]?.setAttribute("transform", `translate(${n.x},${n.y}) scale(${s})`));

        if (!graph.clusterEls.length) return;
        const groups = new Map();
        for (const n of graph.nodes) {
            let g = groups.get(n.gv);
            if (!g) groups.set(n.gv, (g = { x: 0, y: 0, c: 0, list: [] }));
            g.x += n.x;
            g.y += n.y;
            g.c++;
            g.list.push(n);
        }
        for (const [value, circle, title] of graph.clusterEls) {
            const g = groups.get(value);
            if (!g) continue;
            const cx = g.x / g.c;
            const cy = g.y / g.c;
            let r = 0;
            for (const n of g.list) r = Math.max(r, Math.hypot(n.x - cx, n.y - cy) + n.r * s);
            r += 16 * s;
            circle.setAttribute("cx", cx);
            circle.setAttribute("cy", cy);
            circle.setAttribute("r", r);
            title.setAttribute("x", cx);
            title.setAttribute("y", cy - r - 7 * graph.labelScale);
        }
    }

    /* ---------- Labels ---------- */

    const overlaps = (placed, box) => placed.some((b) => b[0] < box[2] && box[0] < b[2] && b[1] < box[3] && box[1] < b[3]);

    /*
     * Labels never overlap in "auto" mode. Placed in this order:
     *  1. group bubble titles (largest groups first; overlapping ones are hidden)
     *  2. node labels by n.labelState (set by graph-view applyStyle):
     *     2 = always shown (selection, path, "all" mode)
     *     1 = shown if inside the view and free of other labels, by n.labelPriority
     *     0 = hidden
     */
    function updateLabels() {
        const nodes = graph.nodes;
        if (!nodes.length || !graph.nodeEls.length) return;
        const s = graph.nodeScale;
        const font = LABEL_FONT * graph.labelScale;
        const v = graph.view;
        const pad = 2 * graph.labelScale;
        const placed = [];

        /* 1. Bubble titles: "● value (count)" */
        const titleFont = CLUSTER_FONT * graph.labelScale;
        [...graph.clusterEls]
            .sort((a, b) => (graph.clusters.get(b[0])?.n || 0) - (graph.clusters.get(a[0])?.n || 0))
            .forEach(([value, , title]) => {
                const count = graph.clusters.get(value)?.n ?? "";
                const width = (String(value).length + String(count).length + 5) * titleFont * 0.6;
                const x = +title.getAttribute("x");
                const y = +title.getAttribute("y");
                const box = [x - width / 2, y - titleFont, x + width / 2, y + titleFont * 0.3];
                const fits = !overlaps(placed, box);
                if (fits) placed.push(box);
                title.style.display = fits ? "" : "none";
            });

        /* 2. Node labels (text hangs below the node: see dominant-baseline in graph-view) */
        const shown = new Set();
        const order = nodes
            .map((n, i) => i)
            .filter((i) => nodes[i].labelState > 0)
            .sort((a, b) => nodes[b].labelState - nodes[a].labelState || nodes[b].labelPriority - nodes[a].labelPriority);

        for (const i of order) {
            const n = nodes[i];
            const width = (n.label || n.name).length * font * CHAR_WIDTH;
            const top = n.y + (n.r + n.labelOffset) * s;
            const box = [n.x - width / 2 - pad, top - pad, n.x + width / 2 + pad, top + font * 1.2 + pad];

            if (n.labelState === 1) {
                const outside = box[2] < v.x || box[0] > v.x + v.w || box[3] < v.y || box[1] > v.y + v.h;
                if (outside || overlaps(placed, box)) continue;
            }
            placed.push(box);
            shown.add(i);
        }

        nodes.forEach((n, i) => {
            const el = graph.nodeEls[i];
            if (el) el.lastChild.style.display = shown.has(i) ? "" : "none";
        });
    }

    let labelFrame = 0;
    function scheduleLabels() {
        if (!labelFrame) {
            labelFrame = requestAnimationFrame(() => {
                labelFrame = 0;
                updateLabels();
            });
        }
    }

    /* ---------- Simulation ---------- */

    /* Re-heat the simulation */
    function kick(alpha = 0.6) {
        graph.alpha = Math.max(graph.alpha, alpha);
        if (!graph.raf) graph.raf = requestAnimationFrame(tick);
    }

    let frame = 0;

    /* One simulation step: repulsion, edge springs, gravity to centre / cluster */
    function tick() {
        graph.raf = 0;
        const nodes = graph.nodes;
        const alpha = graph.alpha;
        if (!nodes.length) return;

        for (const n of nodes) {
            n.fx = 0;
            n.fy = 0;
        }

        /* Node repulsion (ignored beyond 400 units) */
        for (let i = 0; i < nodes.length; i++) {
            const a = nodes[i];
            for (let j = i + 1; j < nodes.length; j++) {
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
                const f = 2600 / d2;
                a.fx += f * dx / d;
                a.fy += f * dy / d;
                b.fx -= f * dx / d;
                b.fy -= f * dy / d;
            }
        }

        /* Edge springs (weak between different groups) */
        const grouped = graph.clusters.size > 0;
        for (const e of graph.edges) {
            const a = e.na;
            const b = e.nb;
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const d = Math.sqrt(dx * dx + dy * dy) || 1;
            let f = (d - (grouped ? 70 : 120) / Math.sqrt(e.w)) * 0.03 * Math.min(e.w, 3);
            if (grouped && a.gv !== b.gv) f *= 0.04;
            a.fx += f * dx / d;
            a.fy += f * dy / d;
            b.fx -= f * dx / d;
            b.fy -= f * dy / d;
        }

        /* Gravity and integration */
        for (const n of nodes) {
            const cluster = grouped && graph.clusters.get(n.gv);
            if (cluster) {
                n.fx += (cluster.x - n.x) * 0.04;
                n.fy += (cluster.y - n.y) * 0.04;
            } else {
                n.fx += (CENTER_X - n.x) * 0.003;
                n.fy += (CENTER_Y - n.y) * 0.003;
            }
            if (n.fixed) continue;
            n.vx = Math.max(-25, Math.min(25, (n.vx + n.fx) * 0.7));
            n.vy = Math.max(-25, Math.min(25, (n.vy + n.fy) * 0.7));
            n.x += n.vx * alpha;
            n.y += n.vy * alpha;
        }

        graph.alpha *= 0.985;
        positionElements();
        /* Labels are re-placed a few times per second while nodes move */
        if (++frame % 8 === 0) updateLabels();

        if (graph.alpha > 0.02 || graph.drag) {
            graph.raf = requestAnimationFrame(tick);
        } else {
            graph.alpha = 0;
            updateLabels();
        }
    }

    /* ---------- Fit ---------- */

    /* Fit the viewBox around every node and group bubble, using the real screen ratio */
    function fitView() {
        const nodes = graph.nodes;
        const ratio = aspect();
        if (!nodes.length) {
            graph.view = { x: 0, y: 0, w: WIDTH, h: HEIGHT };
        } else {
            const xs = nodes.map((n) => n.x);
            const ys = nodes.map((n) => n.y);
            for (const [, circle] of graph.clusterEls) {
                const cx = +circle.getAttribute("cx");
                const cy = +circle.getAttribute("cy");
                const r = +circle.getAttribute("r");
                if (!r) continue;
                xs.push(cx - r + 40, cx + r - 40);
                ys.push(cy - r - 10, cy + r - 40);
            }
            const x0 = Math.min(...xs) - 60;
            const x1 = Math.max(...xs) + 60;
            const y0 = Math.min(...ys) - 60;
            const y1 = Math.max(...ys) + 60;
            const w = x1 - x0;
            const h = y1 - y0;
            if (w / h < ratio) {
                const nw = h * ratio;
                graph.view = { x: x0 - (nw - w) / 2, y: y0, w: nw, h };
            } else {
                const nh = w / ratio;
                graph.view = { x: x0, y: y0 - (nh - h) / 2, w, h: nh };
            }
        }
        graph.userZoomed = false;
        setViewBox();
    }

    QE.graphLayout = Object.freeze({
        WIDTH,
        HEIGHT,
        CENTER_X,
        CENTER_Y,
        aspect,
        setViewBox,
        zoomAt,
        zoomBy,
        positionElements,
        updateLabels,
        kick,
        fitView
    });
})();
