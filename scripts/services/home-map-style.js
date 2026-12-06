// 홈 화면 MapLibre 3D 지도 스타일 (OpenFreeMap 벡터 타일).
export function create3DMapStyle() {
    const source = "openfreemap";
    return {
        version: 8,
        sources: {
            [source]: {
                type: "vector",
                url: "https://tiles.openfreemap.org/planet",
                attribution:
                    '<a href="https://openfreemap.org" target="_blank">OpenFreeMap</a> · Data © <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a>',
            },
        },
        layers: [
            { id: "ivi-map-background", type: "background", paint: { "background-color": "#d9dede" } },
            {
                id: "ivi-landcover", type: "fill", source, "source-layer": "landcover",
                paint: {
                    "fill-color": ["match", ["get", "class"], ["wood", "grass"], "#c9d8cd", ["ice", "snow"], "#eef2f2", "#d5ddda"],
                    "fill-opacity": 0.72,
                },
            },
            {
                id: "ivi-landuse", type: "fill", source, "source-layer": "landuse",
                paint: {
                    "fill-color": ["match", ["get", "class"], ["park", "cemetery", "grass"], "#c6d8cb", ["hospital", "school"], "#ded9d5", "#d9dede"],
                    "fill-opacity": 0.64,
                },
            },
            { id: "ivi-water", type: "fill", source, "source-layer": "water", paint: { "fill-color": "#a8c5cf" } },
            {
                id: "ivi-road-casing", type: "line", source, "source-layer": "transportation", minzoom: 7,
                paint: {
                    "line-color": "rgba(141, 151, 153, 0.48)",
                    "line-width": ["interpolate", ["linear"], ["zoom"], 9, 1, 16, 8, 19, 18],
                },
            },
            {
                id: "ivi-roads", type: "line", source, "source-layer": "transportation", minzoom: 7,
                paint: {
                    "line-color": ["match", ["get", "class"], ["motorway", "trunk", "primary"], "#f6f4ef", ["secondary", "tertiary"], "#f0f1ee", "#e9ecea"],
                    "line-width": ["interpolate", ["linear"], ["zoom"], 9, 0.5, 16, 5.5, 19, 14],
                },
            },
            {
                id: "ivi-3d-buildings", type: "fill-extrusion", source, "source-layer": "building", minzoom: 14.5,
                filter: ["!=", ["get", "hide_3d"], true],
                paint: {
                    "fill-extrusion-color": ["interpolate", ["linear"], ["coalesce", ["get", "render_height"], 8], 0, "#d7dcde", 60, "#aebbc2", 180, "#7f929c"],
                    "fill-extrusion-height": ["interpolate", ["linear"], ["zoom"], 14.5, 0, 15.5, ["coalesce", ["get", "render_height"], 8]],
                    "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], 0],
                    "fill-extrusion-opacity": 0.88,
                },
            },
        ],
    };
}

export function createCurrentLocationMarker() {
    const marker = document.createElement("div");
    marker.className = "current-location-marker";
    marker.setAttribute("aria-label", "현재 차량 위치");
    marker.innerHTML = '<svg viewBox="0 0 28 28" aria-hidden="true"><path d="m14 2 10 22-10-4-10 4L14 2Z"></path></svg>';
    return marker;
}
