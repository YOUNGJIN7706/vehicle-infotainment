const ROUTE_SOURCE_ID = "ivi-navigation-route";
const ROUTE_SHADOW_LAYER_ID = "ivi-navigation-route-shadow";
const ROUTE_LINE_LAYER_ID = "ivi-navigation-route-line";
const NAVIGATION_VECTOR_STYLE =
    "https://tiles.openfreemap.org/styles/liberty";
const NAVIGATION_BUILDING_SOURCE_ID = "ivi-navigation-buildings";
const NAVIGATION_BUILDING_LAYER_ID = "ivi-navigation-3d-buildings";
const GUIDANCE_ZOOM = 17;
const GUIDANCE_PITCH = 60;

function isValidPosition(position) {
    return (
        Number.isFinite(Number(position?.lat)) &&
        Number.isFinite(Number(position?.lng))
    );
}

function toLngLat(position) {
    return [Number(position.lng), Number(position.lat)];
}

function createNavigationMapStyle() {
    return {
        version: 8,
        sources: {
            "open-street-map": {
                type: "raster",
                tiles: [
                    "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
                ],
                tileSize: 256,
                attribution:
                    '© <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a>',
            },
        },
        layers: [
            {
                id: "ivi-navigation-background",
                type: "background",
                paint: {
                    "background-color": "#d7dcdb",
                },
            },
            {
                id: "ivi-navigation-map",
                type: "raster",
                source: "open-street-map",
                paint: {
                    "raster-saturation": -0.72,
                    "raster-contrast": 0.08,
                    "raster-brightness-min": 0.18,
                    "raster-brightness-max": 0.94,
                },
            },
        ],
    };
}

function createMarkerElement(type, label) {
    const marker = document.createElement("span");
    marker.className = `nav-marker nav-marker--${type}`;
    marker.setAttribute("role", "img");
    marker.setAttribute("aria-label", label);

    if (type === "vehicle") {
        marker.innerHTML = `
            <span class="nav-marker__pulse" aria-hidden="true"></span>
            <svg viewBox="0 0 28 28" aria-hidden="true">
                <path d="m14 2 10 22-10-4-10 4L14 2Z"></path>
            </svg>
        `;
    } else {
        marker.innerHTML = `
            <svg viewBox="0 0 32 40" aria-hidden="true">
                <path d="M16 39S3 27.3 3 15A13 13 0 1 1 29 15c0 12.3-13 24-13 24Z"></path>
                <circle cx="16" cy="15" r="5"></circle>
            </svg>
        `;
    }

    return marker;
}

function createRouteGeoJSON(coordinates) {
    return {
        type: "Feature",
        properties: {},
        geometry: {
            type: "LineString",
            coordinates: coordinates.map(toLngLat),
        },
    };
}

export class NavigationMap {
    constructor(container) {
        if (!(container instanceof HTMLElement)) {
            throw new TypeError("내비게이션 지도 컨테이너가 필요합니다.");
        }

        this.container = container;
        this.map = null;
        this.origin = null;
        this.routeCoordinates = [];
        this.vehicleMarker = null;
        this.vehicleElement = null;
        this.destinationMarker = null;
        this.destinationElement = null;
        this.styleReady = false;
        this.isGuidanceMode = false;
        this.guidanceHeading = 0;
        this.buildingLayerId = null;
        this.fallbackStyleAttempted = false;
    }

    async init(_unusedLoader, origin) {
        if (this.map) {
            this.relayout();
            return this;
        }
        if (!window.maplibregl?.Map) {
            throw new Error("MapLibre 지도 엔진을 불러오지 못했습니다.");
        }

        const initialPosition = isValidPosition(origin)
            ? origin
            : { lat: 37.5608, lng: 127.006 };

        this.map = new window.maplibregl.Map({
            container: this.container,
            style: NAVIGATION_VECTOR_STYLE,
            center: toLngLat(initialPosition),
            zoom: 14.3,
            pitch: 0,
            bearing: 0,
            minZoom: 3,
            maxZoom: 19,
            attributionControl: false,
            cooperativeGestures: true,
            canvasContextAttributes: {
                antialias: true,
            },
        });

        this.map.addControl(
            new window.maplibregl.AttributionControl({ compact: true }),
            "bottom-left",
        );

        await new Promise((resolve, reject) => {
            const timeout = window.setTimeout(() => {
                reject(new Error("내비게이션 지도 준비 시간이 초과되었습니다."));
            }, 10_000);

            this.map.once("load", () => {
                window.clearTimeout(timeout);
                this.styleReady = true;
                this.ensure3DBuildings();
                this.set3DBuildingsVisibility(false);
                resolve();
            });

            this.map.once("error", (event) => {
                if (this.styleReady) return;
                const message = event?.error?.message || "";
                if (!message) return;
                if (!this.fallbackStyleAttempted) {
                    this.fallbackStyleAttempted = true;
                    this.map.setStyle(createNavigationMapStyle());
                }
                console.warn("내비게이션 지도 타일 오류:", message);
            });
        });

        this.setOrigin(initialPosition);
        return this;
    }

    relayout() {
        this.map?.resize();
    }

    ensure3DBuildings() {
        if (!this.map || !this.styleReady) return;

        const styleLayers = this.map.getStyle()?.layers || [];
        const existingBuildingLayer = styleLayers.find(
            (layer) =>
                layer.type === "fill-extrusion" &&
                layer["source-layer"] === "building",
        );
        let sourceId = existingBuildingLayer?.source;
        let layerId = existingBuildingLayer?.id;

        if (!sourceId) {
            const buildingSourceLayer = styleLayers.find(
                (layer) =>
                    layer.source &&
                    layer["source-layer"] === "building",
            );
            sourceId = buildingSourceLayer?.source;
        }

        if (!sourceId) {
            sourceId = NAVIGATION_BUILDING_SOURCE_ID;
            if (!this.map.getSource(sourceId)) {
                this.map.addSource(sourceId, {
                    type: "vector",
                    url: "https://tiles.openfreemap.org/planet",
                });
            }
        }

        if (!layerId) {
            layerId = NAVIGATION_BUILDING_LAYER_ID;
            const labelLayerId = styleLayers.find(
                (layer) =>
                    layer.type === "symbol" &&
                    Boolean(layer.layout?.["text-field"]),
            )?.id;

            if (!this.map.getLayer(layerId)) {
                this.map.addLayer(
                    {
                        id: layerId,
                        source: sourceId,
                        "source-layer": "building",
                        type: "fill-extrusion",
                        minzoom: 15.5,
                        paint: {
                            "fill-extrusion-color": [
                                "interpolate",
                                ["linear"],
                                ["coalesce", ["get", "render_height"], 0],
                                0,
                                "#577184",
                                60,
                                "#6f91a6",
                                180,
                                "#92bfd0",
                                400,
                                "#c3f5fb",
                            ],
                            "fill-extrusion-height": [
                                "interpolate",
                                ["linear"],
                                ["zoom"],
                                15.5,
                                0,
                                16.2,
                                ["coalesce", ["get", "render_height"], 16],
                            ],
                            "fill-extrusion-base": [
                                "coalesce",
                                ["get", "render_min_height"],
                                0,
                            ],
                            "fill-extrusion-opacity": 0.92,
                            "fill-extrusion-vertical-gradient": true,
                        },
                    },
                    labelLayerId,
                );
            }
        }

        this.buildingLayerId = layerId;
    }

    set3DBuildingsVisibility(isVisible) {
        if (
            !this.map ||
            !this.buildingLayerId ||
            !this.map.getLayer(this.buildingLayerId)
        ) {
            return;
        }

        this.map.setLayoutProperty(
            this.buildingLayerId,
            "visibility",
            isVisible ? "visible" : "none",
        );
    }

    enterGuidanceMode(position, heading = 0) {
        if (!this.map || !isValidPosition(position)) return;

        this.isGuidanceMode = true;
        this.guidanceHeading = Number.isFinite(Number(heading))
            ? Number(heading)
            : 0;
        this.ensure3DBuildings();
        this.set3DBuildingsVisibility(true);
        this.map.stop();
        this.map.easeTo({
            center: toLngLat(position),
            zoom: Math.max(this.map.getZoom(), GUIDANCE_ZOOM),
            pitch: GUIDANCE_PITCH,
            bearing: this.guidanceHeading,
            duration: 650,
            essential: true,
        });
    }

    exitGuidanceMode({ fitRoute = true } = {}) {
        if (!this.map) return;

        this.isGuidanceMode = false;
        this.guidanceHeading = 0;
        this.set3DBuildingsVisibility(false);

        if (fitRoute && this.routeCoordinates.length >= 2) {
            this.fitRoute();
            return;
        }

        this.map.easeTo({
            pitch: 0,
            bearing: 0,
            duration: 450,
            essential: true,
        });
    }

    setOrigin(position) {
        if (!this.map || !isValidPosition(position)) return;

        this.origin = {
            lat: Number(position.lat),
            lng: Number(position.lng),
        };

        if (!this.vehicleElement) {
            this.vehicleElement = createMarkerElement(
                "vehicle",
                "현재 차량 위치",
            );
        }

        if (!this.vehicleMarker) {
            this.vehicleMarker = new window.maplibregl.Marker({
                element: this.vehicleElement,
                anchor: "center",
            })
                .setLngLat(toLngLat(this.origin))
                .addTo(this.map);
        } else {
            this.vehicleMarker.setLngLat(toLngLat(this.origin)).addTo(this.map);
        }
    }

    setDestination(position, label = "목적지") {
        if (!this.map || !isValidPosition(position)) return;

        if (!this.destinationElement) {
            this.destinationElement = createMarkerElement(
                "destination",
                label,
            );
        }
        this.destinationElement.setAttribute("aria-label", label);

        if (!this.destinationMarker) {
            this.destinationMarker = new window.maplibregl.Marker({
                element: this.destinationElement,
                anchor: "bottom",
            })
                .setLngLat(toLngLat(position))
                .addTo(this.map);
        } else {
            this.destinationMarker
                .setLngLat(toLngLat(position))
                .addTo(this.map);
        }
    }

    renderRoute(coordinates) {
        if (!this.map || !this.styleReady) {
            throw new Error("경로를 표시할 지도가 준비되지 않았습니다.");
        }

        const normalized = Array.isArray(coordinates)
            ? coordinates
                  .filter(isValidPosition)
                  .map((position) => ({
                      lat: Number(position.lat),
                      lng: Number(position.lng),
                  }))
            : [];

        if (normalized.length < 2) {
            throw new Error("표시할 경로 좌표가 부족합니다.");
        }

        this.clearRouteLines();
        this.routeCoordinates = normalized;
        this.map.addSource(ROUTE_SOURCE_ID, {
            type: "geojson",
            data: createRouteGeoJSON(normalized),
        });
        this.map.addLayer({
            id: ROUTE_SHADOW_LAYER_ID,
            type: "line",
            source: ROUTE_SOURCE_ID,
            layout: {
                "line-cap": "round",
                "line-join": "round",
            },
            paint: {
                "line-color": "rgba(7, 15, 20, 0.55)",
                "line-width": 11,
                "line-blur": 1.2,
            },
        });
        this.map.addLayer({
            id: ROUTE_LINE_LAYER_ID,
            type: "line",
            source: ROUTE_SOURCE_ID,
            layout: {
                "line-cap": "round",
                "line-join": "round",
            },
            paint: {
                "line-color": "#43b8d7",
                "line-width": 6,
                "line-opacity": 0.96,
            },
        });
    }

    clearRouteLines() {
        if (!this.map || !this.styleReady) return;
        if (this.map.getLayer(ROUTE_LINE_LAYER_ID)) {
            this.map.removeLayer(ROUTE_LINE_LAYER_ID);
        }
        if (this.map.getLayer(ROUTE_SHADOW_LAYER_ID)) {
            this.map.removeLayer(ROUTE_SHADOW_LAYER_ID);
        }
        if (this.map.getSource(ROUTE_SOURCE_ID)) {
            this.map.removeSource(ROUTE_SOURCE_ID);
        }
        this.routeCoordinates = [];
    }

    clearRoute() {
        this.clearRouteLines();
        this.destinationMarker?.remove();
        this.destinationMarker = null;
        this.destinationElement = null;
        if (this.origin) {
            this.moveVehicle(this.origin, 0);
            this.recenter();
        }
    }

    fitRoute() {
        if (!this.map || this.routeCoordinates.length < 2) return;

        const bounds = new window.maplibregl.LngLatBounds();
        this.routeCoordinates.forEach((coordinate) => {
            bounds.extend(toLngLat(coordinate));
        });
        this.map.fitBounds(bounds, {
            padding: { top: 70, right: 58, bottom: 205, left: 58 },
            maxZoom: 16,
            pitch: this.isGuidanceMode ? GUIDANCE_PITCH : 0,
            bearing: this.isGuidanceMode ? this.guidanceHeading : 0,
            duration: 650,
            essential: true,
        });
    }

    recenter() {
        if (!this.map || !this.origin) return;
        this.map.flyTo({
            center: toLngLat(this.origin),
            zoom: Math.max(
                this.map.getZoom(),
                this.isGuidanceMode ? GUIDANCE_ZOOM : 14.5,
            ),
            pitch: this.isGuidanceMode ? GUIDANCE_PITCH : 0,
            bearing: this.isGuidanceMode ? this.guidanceHeading : 0,
            duration: 550,
            essential: true,
        });
    }

    zoomIn() {
        this.map?.zoomIn({ duration: 260 });
    }

    zoomOut() {
        this.map?.zoomOut({ duration: 260 });
    }

    moveVehicle(position, heading = 0, { follow = false } = {}) {
        if (!this.map || !isValidPosition(position)) return;

        if (!this.vehicleElement || !this.vehicleMarker) {
            this.setOrigin(position);
        } else {
            this.vehicleMarker.setLngLat(toLngLat(position)).addTo(this.map);
        }
        this.vehicleElement?.style.setProperty(
            "--vehicle-heading",
            `${Number.isFinite(heading) ? heading : 0}deg`,
        );

        if (follow) {
            this.guidanceHeading = Number.isFinite(Number(heading))
                ? Number(heading)
                : this.guidanceHeading;
            this.map.easeTo({
                center: toLngLat(position),
                zoom: Math.max(this.map.getZoom(), GUIDANCE_ZOOM),
                pitch: this.isGuidanceMode ? GUIDANCE_PITCH : 0,
                bearing: this.isGuidanceMode ? this.guidanceHeading : 0,
                duration: 260,
                essential: true,
            });
        }
    }

    getCameraState() {
        return {
            isGuidanceMode: this.isGuidanceMode,
            pitch: this.map?.getPitch?.() ?? 0,
            bearing: this.map?.getBearing?.() ?? 0,
            zoom: this.map?.getZoom?.() ?? 0,
            buildingsVisible:
                Boolean(
                    this.buildingLayerId &&
                        this.map?.getLayer?.(this.buildingLayerId),
                ) &&
                this.map.getLayoutProperty(
                    this.buildingLayerId,
                    "visibility",
                ) !== "none",
        };
    }

    destroy() {
        this.clearRouteLines();
        this.vehicleMarker?.remove();
        this.destinationMarker?.remove();
        this.map?.remove();
        this.vehicleMarker = null;
        this.destinationMarker = null;
        this.vehicleElement = null;
        this.destinationElement = null;
        this.map = null;
        this.styleReady = false;
        this.isGuidanceMode = false;
        this.guidanceHeading = 0;
        this.buildingLayerId = null;
        this.fallbackStyleAttempted = false;
        this.container.replaceChildren();
    }
}
