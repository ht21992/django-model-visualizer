(function () {
    const svg = document.getElementById("graph");
    const form = document.getElementById("filter-form");
    const modelCountEl = document.getElementById("meta-model-count");
    const edgeCountEl = document.getElementById("meta-edge-count");
    const toastEl = document.getElementById("mv-toast");
    let toastTimer = null;

    if (!svg || !form) {
        console.error("Required DOM elements not found.");
        return;
    }

    const SVG_NS = "http://www.w3.org/2000/svg";

    const CONFIG = {
        boxWidth: 320,
        headerHeight: 54,
        fieldHeight: 20,
        fieldRowGap: 8,
        boxPadding: 14,
        appGapX: 140,
        modelGapX: 70,
        modelGapY: 60,
        appGapY: 100,
        canvasPadding: 80,
        zoomMin: 0.35,
        zoomMax: 7.2,
    };

    let state = {
        payload: null,
        positions: {},
        scale: 1,
        panX: 0,
        panY: 0,
        draggingNodeId: null,
        dragOffsetX: 0,
        dragOffsetY: 0,
        panning: false,
        panStartX: 0,
        panStartY: 0,
        hoveredModelId: null,
        selectedModelId: null,
    };

    let viewportGroup = null;
    let edgesLayer = null;
    let nodesLayer = null;



    function showToast(message, level = "error") {
        if (!toastEl) return;

        toastEl.textContent = message;
        toastEl.hidden = false;
        toastEl.className = "mv-toast";

        if (level === "success") {
            toastEl.classList.add("mv-toast-success");
        } else if (level === "warning") {
            toastEl.classList.add("mv-toast-warning");
        }

        if (toastTimer) {
            clearTimeout(toastTimer);
        }

        toastTimer = setTimeout(() => {
            toastEl.hidden = true;
        }, 3500);
    }

    function extractErrorMessage(payload) {
        if (!payload) {
            return "Something went wrong.";
        }

        const nonFieldErrors = payload.errors?.__all__;
        if (Array.isArray(nonFieldErrors) && nonFieldErrors.length > 0) {
            return nonFieldErrors[0].message;
        }

        for (const fieldName of Object.keys(payload.errors || {})) {
            const fieldErrors = payload.errors[fieldName];
            if (Array.isArray(fieldErrors) && fieldErrors.length > 0) {
                return fieldErrors[0].message;
            }
        }

        return payload.message || "Invalid request.";
    }


    function createSvgElement(tag, attrs = {}) {
        const el = document.createElementNS(SVG_NS, tag);
        for (const [key, value] of Object.entries(attrs)) {
            el.setAttribute(key, value);
        }
        return el;
    }

    function clearSvg() {
        while (svg.firstChild) {
            svg.removeChild(svg.firstChild);
        }
    }

    function buildQueryString(formEl) {
        const params = new URLSearchParams();
        const data = new FormData(formEl);

        for (const [key, value] of data.entries()) {
            if (value !== "") {
                params.set(key, value);
            }
        }

        for (const checkbox of formEl.querySelectorAll('input[type="checkbox"]')) {
            if (!checkbox.checked) {
                params.delete(checkbox.name);
            }
        }

        return params.toString();
    }

    function getBoxHeight(model) {
        const fieldBlockHeight = model.fields.length * (CONFIG.fieldHeight + CONFIG.fieldRowGap);
        return CONFIG.headerHeight + fieldBlockHeight + (CONFIG.boxPadding * 2);
    }

    function getModelById(modelId) {
        return state.payload.models.find((m) => m.id === modelId);
    }

    function buildCanvasSkeleton() {
        const defs = createSvgElement("defs");

        const arrowMarker = createSvgElement("marker", {
            id: "edge-arrow",
            markerWidth: "10",
            markerHeight: "10",
            refX: "8",
            refY: "5",
            orient: "auto",
            markerUnits: "strokeWidth",
        });

        const arrowPath = createSvgElement("path", {
            d: "M 0 0 L 10 5 L 0 10 z",
            fill: "#94a3b8",
        });

        arrowMarker.appendChild(arrowPath);
        defs.appendChild(arrowMarker);

        const gridPattern = createSvgElement("pattern", {
            id: "grid-pattern",
            width: "30",
            height: "30",
            patternUnits: "userSpaceOnUse",
        });

        const gridPath = createSvgElement("path", {
            d: "M 30 0 L 0 0 0 30",
            fill: "none",
            stroke: "#e9eef5",
            "stroke-width": "1",
        });

        gridPattern.appendChild(gridPath);
        defs.appendChild(gridPattern);
        svg.appendChild(defs);

        const bg = createSvgElement("rect", {
            x: "-10000",
            y: "-10000",
            width: "20000",
            height: "20000",
            fill: "url(#grid-pattern)",
            class: "mv-grid",
        });
        svg.appendChild(bg);

        viewportGroup = createSvgElement("g", { class: "viewport" });
        edgesLayer = createSvgElement("g", { class: "edges-layer" });
        nodesLayer = createSvgElement("g", { class: "nodes-layer" });

        viewportGroup.appendChild(edgesLayer);
        viewportGroup.appendChild(nodesLayer);
        svg.appendChild(viewportGroup);
    }

    function applyViewportTransform() {
        viewportGroup.setAttribute(
            "transform",
            `translate(${state.panX} ${state.panY}) scale(${state.scale})`
        );
    }

    function groupModelsByApp(models) {
        const grouped = {};
        for (const model of models) {
            if (!grouped[model.app_label]) {
                grouped[model.app_label] = [];
            }
            grouped[model.app_label].push(model);
        }

        const appLabels = Object.keys(grouped).sort();
        for (const appLabel of appLabels) {
            grouped[appLabel].sort((a, b) => a.name.localeCompare(b.name));
        }

        return appLabels.map((appLabel) => ({
            appLabel,
            models: grouped[appLabel],
        }));
    }

    function computeInitialLayout(models) {
        const groupedApps = groupModelsByApp(models);
        const positions = {};

        let currentY = CONFIG.canvasPadding;
        let maxCanvasWidth = 0;

        groupedApps.forEach((group) => {
            let currentX = CONFIG.canvasPadding;
            let rowMaxHeight = 0;
            let groupBottomY = currentY;

            group.models.forEach((model, index) => {
                const height = getBoxHeight(model);

                if (index > 0 && index % 3 === 0) {
                    currentX = CONFIG.canvasPadding;
                    currentY += rowMaxHeight + CONFIG.modelGapY;
                    rowMaxHeight = 0;
                }

                positions[model.id] = {
                    x: currentX,
                    y: currentY,
                    width: CONFIG.boxWidth,
                    height: height,
                };

                currentX += CONFIG.boxWidth + CONFIG.modelGapX;
                rowMaxHeight = Math.max(rowMaxHeight, height);
                groupBottomY = Math.max(groupBottomY, currentY + height);
                maxCanvasWidth = Math.max(maxCanvasWidth, currentX);
            });

            currentY = groupBottomY + CONFIG.appGapY;
        });

        const totalHeight = currentY + CONFIG.canvasPadding;
        const totalWidth = maxCanvasWidth + CONFIG.canvasPadding;

        return {
            positions,
            totalWidth: Math.max(totalWidth, 1600),
            totalHeight: Math.max(totalHeight, 1000),
        };
    }

    function enrichPositions() {
        for (const [modelId, pos] of Object.entries(state.positions)) {
            pos.leftX = pos.x;
            pos.rightX = pos.x + pos.width;
            pos.topY = pos.y;
            pos.bottomY = pos.y + pos.height;
            pos.centerX = pos.x + (pos.width / 2);
            pos.centerY = pos.y + (pos.height / 2);
        }
    }

    function chooseEdgeAnchors(from, to) {
        const dx = to.centerX - from.centerX;
        const dy = to.centerY - from.centerY;

        if (Math.abs(dx) > Math.abs(dy)) {
            if (dx >= 0) {
                return {
                    startX: from.rightX,
                    startY: from.centerY,
                    endX: to.leftX,
                    endY: to.centerY,
                    horizontal: true,
                };
            }
            return {
                startX: from.leftX,
                startY: from.centerY,
                endX: to.rightX,
                endY: to.centerY,
                horizontal: true,
            };
        }

        if (dy >= 0) {
            return {
                startX: from.centerX,
                startY: from.bottomY,
                endX: to.centerX,
                endY: to.topY,
                horizontal: false,
            };
        }

        return {
            startX: from.centerX,
            startY: from.topY,
            endX: to.centerX,
            endY: to.bottomY,
            horizontal: false,
        };
    }

    function edgePath(from, to) {
        const points = chooseEdgeAnchors(from, to);

        if (points.horizontal) {
            const bend = Math.max(40, Math.abs(points.endX - points.startX) * 0.35);
            return `M ${points.startX} ${points.startY}
                    C ${points.startX + (points.endX > points.startX ? bend : -bend)} ${points.startY},
                      ${points.endX - (points.endX > points.startX ? bend : -bend)} ${points.endY},
                      ${points.endX} ${points.endY}`;
        }

        const bend = Math.max(40, Math.abs(points.endY - points.startY) * 0.35);
        return `M ${points.startX} ${points.startY}
                C ${points.startX} ${points.startY + (points.endY > points.startY ? bend : -bend)},
                  ${points.endX} ${points.endY - (points.endY > points.startY ? bend : -bend)},
                  ${points.endX} ${points.endY}`;
    }

    function isEdgeRelatedToModel(edge, modelId) {
        return edge.from === modelId || edge.to === modelId;
    }

    function isConnectedToSelected(modelId) {
        if (!state.selectedModelId) return false;
        if (modelId === state.selectedModelId) return true;

        return state.payload.edges.some(
            (edge) =>
                (edge.from === state.selectedModelId && edge.to === modelId) ||
                (edge.to === state.selectedModelId && edge.from === modelId)
        );
    }

    function renderEdges() {
        edgesLayer.innerHTML = "";

        state.payload.edges.forEach((edge) => {
            const from = state.positions[edge.from];
            const to = state.positions[edge.to];

            if (!from || !to) return;

            const path = createSvgElement("path", {
                d: edgePath(from, to),
                class: `edge edge-${edge.type}`,
                "marker-end": "url(#edge-arrow)",
                "data-from": edge.from,
                "data-to": edge.to,
            });

            const relatedToHover = state.hoveredModelId && isEdgeRelatedToModel(edge, state.hoveredModelId);
            const relatedToSelected = state.selectedModelId && isEdgeRelatedToModel(edge, state.selectedModelId);

            if (relatedToHover || relatedToSelected) {
                path.classList.add("edge-active");
            } else if (state.hoveredModelId || state.selectedModelId) {
                path.classList.add("edge-dim");
            }

            edgesLayer.appendChild(path);
        });
    }

    function createFieldText(pos, field, index) {
        const rowStep = CONFIG.fieldHeight + CONFIG.fieldRowGap;

        const text = createSvgElement("text", {
            x: CONFIG.boxPadding,
            y: CONFIG.headerHeight + CONFIG.boxPadding + 13 + (index * rowStep),
            class: "field",
        });

        let suffix = field.type;
        if (field.primary_key) suffix += " PK";
        else if (field.unique) suffix += " UQ";
        else if (field.null) suffix += " NULL";

        text.textContent = `${field.name}: ${suffix}`;
        return text;
    }


    function renderNodes() {
        nodesLayer.innerHTML = "";

        state.payload.models.forEach((model) => {
            const pos = state.positions[model.id];
            if (!pos) return;

            const group = createSvgElement("g", {
                class: "node",
                "data-model-id": model.id,
                transform: `translate(${pos.x} ${pos.y})`,
            });

            if (state.selectedModelId === model.id) {
                group.classList.add("node-selected");
            } else if (isConnectedToSelected(model.id)) {
                group.classList.add("node-connected");
            } else if (state.selectedModelId) {
                group.classList.add("node-dim");
            }

            const rect = createSvgElement("rect", {
                x: 0,
                y: 0,
                width: pos.width,
                height: pos.height,
                rx: 16,
                ry: 16,
                class: "node-card",
            });

            const header = createSvgElement("rect", {
                x: 0,
                y: 0,
                width: pos.width,
                height: CONFIG.headerHeight,
                rx: 16,
                ry: 16,
                class: "node-header",
            });

            const title = createSvgElement("text", {
                x: CONFIG.boxPadding,
                y: 22,
                class: "title",
            });
            title.textContent = model.name;

            const subtitle = createSvgElement("text", {
                x: CONFIG.boxPadding,
                y: 40,
                class: "subtitle",
                fill: "url(#grid-pattern)",

            });
            subtitle.textContent = `${model.app_label} • ${model.db_table}`;

            group.appendChild(rect);
            group.appendChild(header);
            group.appendChild(title);
            group.appendChild(subtitle);


            const rowStep = CONFIG.fieldHeight + CONFIG.fieldRowGap;

            model.fields.forEach((field, index) => {

                const fieldBg = createSvgElement("rect", {
                    x: 8,
                    y: CONFIG.headerHeight + CONFIG.boxPadding + (index * rowStep),
                    width: pos.width - 16,
                    height: 18,
                    rx: 6,
                    ry: 6,
                    class: field.kind === "field" ? "field-row" : `field-row relation-row relation-${field.kind}`,
                    appGapY: 100,
                    canvasPadding: 80,
                });

                group.appendChild(fieldBg);
                group.appendChild(createFieldText(pos, field, index));
            });

            group.addEventListener("mouseenter", () => {
                state.hoveredModelId = model.id;
                renderEdges();
            });

            group.addEventListener("mouseleave", () => {
                state.hoveredModelId = null;
                renderEdges();
            });

            group.addEventListener("click", (event) => {
                event.stopPropagation();
                state.selectedModelId = state.selectedModelId === model.id ? null : model.id;
                renderAll();
            });

            group.addEventListener("mousedown", (event) => {
                if (event.button !== 0) return;

                state.draggingNodeId = model.id;

                const point = screenToSvg(event.clientX, event.clientY);
                state.dragOffsetX = point.x - pos.x;
                state.dragOffsetY = point.y - pos.y;

                group.classList.add("dragging");
                event.stopPropagation();
                event.preventDefault();
            });

            nodesLayer.appendChild(group);
        });
    }

    function renderAll() {
        enrichPositions();
        renderEdges();
        renderNodes();
    }

    function screenToSvg(clientX, clientY) {
        const pt = svg.createSVGPoint();
        pt.x = clientX;
        pt.y = clientY;
        const transformed = pt.matrixTransform(svg.getScreenCTM().inverse());
        return {
            x: (transformed.x - state.panX) / state.scale,
            y: (transformed.y - state.panY) / state.scale,
        };
    }

    function fitCanvas(totalWidth, totalHeight) {
        svg.setAttribute("viewBox", `0 0 ${Math.max(totalWidth, 1800)} ${Math.max(totalHeight, 1200)}`);
        svg.setAttribute("width", "100%");
        svg.setAttribute("height", "100%");
    }

    function renderGraph(payload) {
        state.payload = payload;
        state.selectedModelId = null;
        state.hoveredModelId = null;

        if (modelCountEl) modelCountEl.textContent = payload.meta.model_count;
        if (edgeCountEl) edgeCountEl.textContent = payload.meta.edge_count;

        clearSvg();
        buildCanvasSkeleton();

        const layout = computeInitialLayout(payload.models);
        state.positions = layout.positions;
        state.scale = 1;
        state.panX = 0;
        state.panY = 0;

        fitCanvas(layout.totalWidth, layout.totalHeight);
        applyViewportTransform();
        renderAll();
    }

    function fetchGraph() {
        const qs = buildQueryString(form);
        const url = qs ? `${window.MODEL_GRAPH_API_URL}?${qs}` : window.MODEL_GRAPH_API_URL;

        fetch(url)
            .then(async (response) => {
                const data = await response.json();

                if (!response.ok) {
                    throw { status: response.status, data: data };
                }

                return data;
            })
            .then((payload) => {
                renderGraph(payload);
            })
            .catch((error) => {
                console.error("Failed to fetch/render graph:", error);

                if (error.status === 400) {
                    showToast(extractErrorMessage(error.data), "warning");
                } else {
                    showToast("Unable to load the model graph.");
                }
            });
    }


    svg.addEventListener("mousedown", (event) => {
        if (event.button !== 0) return;
        if (event.target.closest(".node")) return;

        state.panning = true;
        state.panStartX = event.clientX - state.panX;
        state.panStartY = event.clientY - state.panY;
        svg.classList.add("is-panning");
    });

    window.addEventListener("mousemove", (event) => {
        if (state.draggingNodeId) {
            const point = screenToSvg(event.clientX, event.clientY);
            const pos = state.positions[state.draggingNodeId];
            pos.x = point.x - state.dragOffsetX;
            pos.y = point.y - state.dragOffsetY;

            renderAll();
            return;
        }

        if (state.panning) {
            state.panX = event.clientX - state.panStartX;
            state.panY = event.clientY - state.panStartY;
            applyViewportTransform();
        }
    });

    window.addEventListener("mouseup", () => {
        state.draggingNodeId = null;
        state.panning = false;
        svg.classList.remove("is-panning");

        document.querySelectorAll(".node.dragging").forEach((el) => {
            el.classList.remove("dragging");
        });
    });

    svg.addEventListener(
        "wheel",
        (event) => {
            event.preventDefault();

            const direction = event.deltaY > 0 ? -0.1 : 0.1;
            const nextScale = Math.min(CONFIG.zoomMax, Math.max(CONFIG.zoomMin, state.scale + direction));

            if (nextScale === state.scale) return;

            const mouse = screenToSvg(event.clientX, event.clientY);
            const scaleRatio = nextScale / state.scale;

            state.panX -= (mouse.x * nextScale - mouse.x * state.scale);
            state.panY -= (mouse.y * nextScale - mouse.y * state.scale);
            state.scale = scaleRatio * state.scale;

            applyViewportTransform();
        },
        { passive: false }
    );

    svg.addEventListener("click", (event) => {
        if (!event.target.closest(".node")) {
            state.selectedModelId = null;
            renderAll();
        }
    });

    form.addEventListener("submit", (event) => {
        event.preventDefault();

        const qs = buildQueryString(form);
        const newUrl = qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
        window.history.replaceState({}, "", newUrl);

        fetchGraph();
    });

    const toolbar = document.getElementById("viz-toolbar");
    if (toolbar) {
        toolbar.addEventListener("click", (event) => {
            const action = event.target.dataset.action;
            if (!action) return;

            if (action === "reset-layout" && state.payload) {
                const layout = computeInitialLayout(state.payload.models);
                state.positions = layout.positions;
                state.scale = 1;
                state.panX = 0;
                state.panY = 0;
                applyViewportTransform();
                renderAll();
            }

            if (action === "zoom-in") {
                state.scale = Math.min(CONFIG.zoomMax, state.scale + 0.1);
                applyViewportTransform();
            }

            if (action === "zoom-out") {
                state.scale = Math.max(CONFIG.zoomMin, state.scale - 0.1);
                applyViewportTransform();
            }
        });
    }

    fetchGraph();
})();