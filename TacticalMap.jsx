import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { Layers, Crosshair, AlertTriangle, ArrowRightLeft } from 'lucide-react';

const HAZARD_COLORS = {
  FLASH_FLOOD: { fill: '#3b82f6', stroke: '#60a5fa' },
  BRIDGE_COLLAPSE: { fill: '#f43f5e', stroke: '#fb7185' },
  WILDFIRE_SMOKE: { fill: '#f97316', stroke: '#fb923c' },
  TOXIC_PLUME: { fill: '#eab308', stroke: '#facc15' },
  SEVERE_STORM: { fill: '#a855f7', stroke: '#c084fc' },
  GPS_BLACKOUT: { fill: '#ec4899', stroke: '#f472b6' },
};

const MODE_COLORS = {
  truck: '#f59e0b',
  drone: '#22d3ee',
  rover: '#10b981',
};

function createVehicleIcon(v, isFocused) {
  const color = MODE_COLORS[v.mode] || '#38bdf8';
  const ring = isFocused ? `box-shadow: 0 0 0 3px #fff, 0 0 18px ${color};` : `box-shadow: 0 0 12px ${color}99;`;

  let shape = '';
  if (v.mode === 'drone') {
    shape = `<svg width="24" height="24" viewBox="0 0 24 24" style="transform:rotate(${v.headingDeg}deg)">
      <polygon points="12,2 21,20 12,15 3,20" fill="${color}" stroke="#040812" stroke-width="1.5"/>
    </svg>`;
  } else if (v.mode === 'rover') {
    shape = `<svg width="22" height="22" viewBox="0 0 24 24">
      <rect x="4" y="4" width="16" height="16" rx="4" fill="${color}" stroke="#040812" stroke-width="1.8"/>
      <circle cx="12" cy="12" r="3" fill="#040812"/>
    </svg>`;
  } else {
    shape = `<svg width="24" height="24" viewBox="0 0 24 24">
      <rect x="3" y="6" width="18" height="12" rx="3" fill="${color}" stroke="#040812" stroke-width="1.8"/>
      <circle cx="8" cy="12" r="2" fill="#040812"/>
      <circle cx="16" cy="12" r="2" fill="#040812"/>
    </svg>`;
  }

  return L.divIcon({
    className: 'custom-vehicle-marker',
    iconSize: [28, 28],
    iconAnchor: [14, 14],
    html: `<div style="position:relative;width:28px;height:28px;display:flex;align-items:center;justify-content:center;border-radius:50%;background:rgba(4,8,18,0.8);border:1.5px solid ${color};${ring}">
      ${shape}
      <span style="position:absolute;top:-15px;left:50%;transform:translateX(-50%);white-space:nowrap;font-family:'JetBrains Mono',monospace;font-size:9px;font-weight:700;color:#f8fafc;background:rgba(4,8,18,0.88);padding:1px 4px;border-radius:3px;border:1px solid ${color}55;">${v.callsign}</span>
    </div>`,
  });
}

function createSosIcon(sos) {
  const color = sos.priority === 'P1' ? '#f43f5e' : '#f59e0b';
  return L.divIcon({
    className: 'custom-sos-marker',
    iconSize: [30, 30],
    iconAnchor: [15, 15],
    html: `<div style="position:relative;width:30px;height:30px;display:flex;align-items:center;justify-content:center;">
      <div class="sos-pulse-ring" style="position:absolute;inset:2px;border-radius:50%;border:2px solid ${color};"></div>
      <div style="width:14px;height:14px;border-radius:50%;background:${color};border:2px solid #fff;display:flex;align-items:center;justify-content:center;font-size:8px;font-weight:800;color:#fff;">!</div>
      <span style="position:absolute;bottom:-13px;left:50%;transform:translateX(-50%);white-space:nowrap;font-family:'JetBrains Mono',monospace;font-size:9px;font-weight:700;color:#fecdd3;background:rgba(76,5,25,0.9);padding:0 4px;border-radius:3px;border:1px solid ${color};">${sos.id}</span>
    </div>`,
  });
}

function createNodeIcon(node) {
  const palette = {
    depot: { bg: '#0e7490', border: '#22d3ee', tag: 'DEPOT' },
    handoff: { bg: '#4c1d95', border: '#a78bfa', tag: 'HUB' },
    hospital: { bg: '#065f46', border: '#34d399', tag: 'MED' },
    bridge: { bg: '#78350f', border: '#fbbf24', tag: 'BRG' },
  };
  const style = palette[node.type];
  if (!style) {
    return L.divIcon({
      className: 'node-dot',
      iconSize: [8, 8],
      iconAnchor: [4, 4],
      html: `<div style="width:7px;height:7px;border-radius:50%;background:#475569;border:1px solid #94a3b8;"></div>`,
    });
  }

  return L.divIcon({
    className: 'node-badge',
    iconSize: [14, 14],
    iconAnchor: [7, 7],
    html: `<div style="position:relative;width:14px;height:14px;border-radius:3px;background:${style.bg};border:1.5px solid ${style.border};">
      <span style="position:absolute;top:15px;left:50%;transform:translateX(-50%);white-space:nowrap;font-size:9px;font-weight:600;color:#cbd5e1;text-shadow:0 1px 3px #000;">${node.name.split(' ')[0]}</span>
    </div>`,
  });
}

export default function TacticalMap({
  theater,
  hazardLayer,
  vehicles,
  invalidatedTrails,
  sosQueue,
  handoffs,
  focusedVehicleId,
  mapClickMode,
  onMapAction,
  latestBanner,
}) {
  const mapElRef = useRef(null);
  const mapRef = useRef(null);
  const layersRef = useRef({
    graph: null,
    hazards: null,
    routes: null,
    handoffs: null,
    sos: null,
    vehicles: null,
  });

  const [showGraph, setShowGraph] = useState(true);
  const [showAerial, setShowAerial] = useState(true);
  const mapClickModeRef = useRef(mapClickMode);
  const onMapActionRef = useRef(onMapAction);
  mapClickModeRef.current = mapClickMode;
  onMapActionRef.current = onMapAction;

  // Initialize Leaflet Map once
  useEffect(() => {
    if (!mapElRef.current || mapRef.current) return;

    const map = L.map(mapElRef.current, {
      center: [37.778, -122.385],
      zoom: 12,
      zoomControl: false,
      preferCanvas: true,
    });

    L.control.zoom({ position: 'bottomright' }).addTo(map);

    // OpenStreetMap tiles styled with tactical dark CSS filter (no API key watermark)
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 18,
      className: 'dark-tactical-tiles',
    }).addTo(map);

    layersRef.current.graph = L.layerGroup().addTo(map);
    layersRef.current.hazards = L.layerGroup().addTo(map);
    layersRef.current.routes = L.layerGroup().addTo(map);
    layersRef.current.handoffs = L.layerGroup().addTo(map);
    layersRef.current.sos = L.layerGroup().addTo(map);
    layersRef.current.vehicles = L.layerGroup().addTo(map);

    map.on('click', (e) => {
      if (mapClickModeRef.current && mapClickModeRef.current !== 'INSPECT') {
        onMapActionRef.current?.(mapClickModeRef.current, e.latlng.lat, e.latlng.lng);
      }
    });

    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Update cursor when click mode changes
  useEffect(() => {
    if (!mapElRef.current) return;
    mapElRef.current.style.cursor = mapClickMode === 'INSPECT' ? 'grab' : 'crosshair';
  }, [mapClickMode]);

  // Center on focused vehicle
  useEffect(() => {
    if (!focusedVehicleId || !mapRef.current) return;
    const v = vehicles.find((item) => item.id === focusedVehicleId);
    if (v) {
      mapRef.current.panTo([v.lat, v.lng], { animate: true, duration: 0.4 });
    }
  }, [focusedVehicleId]);

  // Render Theater Infrastructure Graph
  useEffect(() => {
    const group = layersRef.current.graph;
    if (!group || !theater?.nodes?.length) return;
    group.clearLayers();
    if (!showGraph) return;

    const blockedSet = new Set(theater.blockedEdges || []);

    for (const edge of theater.edges) {
      const isAerial = edge.kind === 'aerial';
      if (isAerial && !showAerial) continue;
      const isBlocked = blockedSet.has(edge.id);

      L.polyline(edge.coords, {
        color: isBlocked
          ? '#f43f5e'
          : isAerial
          ? 'rgba(34, 211, 238, 0.22)'
          : edge.kind === 'amphibious'
          ? 'rgba(16, 185, 129, 0.25)'
          : 'rgba(148, 163, 184, 0.22)',
        weight: isBlocked ? 3 : isAerial ? 1.2 : 2,
        dashArray: isBlocked ? '6 6' : isAerial ? '4 6' : edge.kind === 'amphibious' ? '3 4' : null,
      })
        .bindTooltip(
          `<div style="font-size:11px"><b>${edge.id}</b> (${edge.kind})<br/>Modes: ${edge.modes.join(', ')}${
            isBlocked ? '<br/><span style="color:#fb7185">SEVERED / BLOCKED</span>' : ''
          }</div>`
        )
        .addTo(group);
    }

    for (const node of theater.nodes) {
      L.marker([node.lat, node.lng], { icon: createNodeIcon(node), interactive: true })
        .bindPopup(
          `<div style="font-size:12px"><b>${node.name}</b><br/>ID: <code>${node.id}</code><br/>Type: ${node.type.toUpperCase()} | Sector: ${node.sector}</div>`
        )
        .addTo(group);
    }
  }, [theater, showGraph, showAerial]);

  // Render Dynamic Hazard Risk Polygon Layer
  useEffect(() => {
    const group = layersRef.current.hazards;
    if (!group) return;
    group.clearLayers();
    if (!hazardLayer?.features?.length) return;

    // Render BUFFER tiers first, CORE tiers on top
    const sorted = [...hazardLayer.features].sort((a, b) =>
      a.properties.tier === 'BUFFER' ? -1 : 1
    );

    L.geoJSON(
      { type: 'FeatureCollection', features: sorted },
      {
        style: (feature) => {
          const p = feature.properties;
          const palette = HAZARD_COLORS[p.hazardType] || { fill: '#f43f5e', stroke: '#fb7185' };
          const isCore = p.tier === 'CORE';
          return {
            color: palette.stroke,
            fillColor: palette.fill,
            weight: isCore ? 2.2 : 1.2,
            dashArray: isCore ? null : '5 5',
            fillOpacity: isCore ? (p.severity === 'CRITICAL' ? 0.34 : 0.24) : 0.11,
            opacity: isCore ? 0.9 : 0.55,
          };
        },
        onEachFeature: (feature, layer) => {
          const p = feature.properties;
          layer.bindPopup(
            `<div style="font-size:11px;line-height:1.5">
              <div style="font-weight:700;color:#fb7185">${p.name}</div>
              <div>Type: <b>${p.hazardType}</b> | Severity: <b>${p.severity}</b></div>
              <div>Radius: ${p.radiusKm} km | Wind Shear: ${p.windShearKt} kt</div>
              <div>Sentinel Confidence: ${Math.round(p.confidence * 100)}%</div>
              <div>Sources: <code>${(p.sources || []).join(', ')}</code></div>
            </div>`
          );
        },
      }
    ).addTo(group);
  }, [hazardLayer]);

  // Render Active Vehicle Routes + Invalidated Route Flashes
  useEffect(() => {
    const group = layersRef.current.routes;
    if (!group) return;
    group.clearLayers();

    // Flashing red dashed trails for recently invalidated routes
    for (const trail of invalidatedTrails || []) {
      if (!trail.coords || trail.coords.length < 2) continue;
      const latLngs = trail.coords.map((c) => [c.lat, c.lng]);
      L.polyline(latLngs, {
        color: '#f43f5e',
        weight: 4,
        dashArray: '8 6',
        opacity: 0.9,
        className: 'route-invalidated-flash',
      })
        .bindTooltip(`ROUTE_INVALIDATED (${trail.hazardType})`)
        .addTo(group);
    }

    // Active safe routes
    for (const v of vehicles || []) {
      if (!v.activeRoute?.coords || v.activeRoute.coords.length < 2) continue;
      const color = MODE_COLORS[v.mode] || '#38bdf8';
      const latLngs = [[v.lat, v.lng], ...v.activeRoute.coords.map((c) => [c.lat, c.lng])];

      L.polyline(latLngs, {
        color,
        weight: v.id === focusedVehicleId ? 4.5 : 3,
        opacity: 0.88,
        dashArray: v.mode === 'drone' ? '7 6' : v.mode === 'rover' ? '4 4' : null,
      })
        .bindTooltip(
          `${v.callsign} -> ${v.activeRoute.targetNodeId} (ETA ${v.activeRoute.etaMinutes}m)`
        )
        .addTo(group);
    }
  }, [vehicles, invalidatedTrails, focusedVehicleId]);

  // Render Multi-Modal Handoff Hub Rings
  useEffect(() => {
    const group = layersRef.current.handoffs;
    if (!group) return;
    group.clearLayers();

    for (const ho of handoffs || []) {
      if (ho.stage === 'COMPLETED' || !ho.hubCoord) continue;
      L.circleMarker([ho.hubCoord.lat, ho.hubCoord.lng], {
        radius: 16,
        color: '#a78bfa',
        fillColor: '#7c3aed',
        fillOpacity: 0.25,
        weight: 2,
        dashArray: '4 3',
      })
        .bindTooltip(
          `<div style="font-size:11px"><b>HANDOFF ${ho.id}</b><br/>${ho.donorCallsign} &rarr; ${ho.receiverCallsign}<br/>Stage: ${ho.stage}</div>`
        )
        .addTo(group);
    }
  }, [handoffs]);

  // Render SOS Beacons
  useEffect(() => {
    const group = layersRef.current.sos;
    if (!group) return;
    group.clearLayers();

    for (const sos of sosQueue || []) {
      if (sos.status === 'RESOLVED') continue;
      L.marker([sos.lat, sos.lng], { icon: createSosIcon(sos) })
        .bindPopup(
          `<div style="font-size:11px;line-height:1.5">
            <div style="font-weight:700;color:#fda4af">${sos.id} (${sos.priority}) — ${sos.locationName}</div>
            <div>Civilians: <b>${sos.civilians}</b> | Cargo: <b>${sos.cargo}</b></div>
            <div>Status: <b>${sos.status}</b></div>
            <div>Assigned: ${(sos.assignedVehicles || []).join(', ') || 'Pending'}</div>
          </div>`
        )
        .addTo(group);
    }
  }, [sosQueue]);

  // Render Autonomous Fleet Markers
  useEffect(() => {
    const group = layersRef.current.vehicles;
    if (!group) return;
    group.clearLayers();

    for (const v of vehicles || []) {
      L.marker([v.lat, v.lng], {
        icon: createVehicleIcon(v, v.id === focusedVehicleId),
        zIndexOffset: v.id === focusedVehicleId ? 1000 : 200,
      })
        .bindPopup(
          `<div style="font-size:11px;line-height:1.5">
            <div style="font-weight:700;color:${MODE_COLORS[v.mode]}">${v.callsign} (${v.id})</div>
            <div>${v.label}</div>
            <div>Status: <b>${v.status}</b> | Speed: ${v.actualSpeedKmh} km/h</div>
            <div>Energy: ${v.batteryOrFuelPct}% | Cargo: ${v.cargo || 'Standby'}</div>
          </div>`
        )
        .addTo(group);
    }
  }, [vehicles, focusedVehicleId]);

  return (
    <div style={{ position: 'relative', width: '100%', height: '100%' }}>
      <div ref={mapElRef} style={{ width: '100%', height: '100%' }} />

      {/* Top-Center Live Alert Banner */}
      {latestBanner && (
        <div
          className="alert-banner"
          style={{
            position: 'absolute',
            top: 12,
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 500,
            maxWidth: '90%',
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: '7px 14px',
            borderRadius: 8,
            background:
              latestBanner.kind === 'INVALIDATED'
                ? 'rgba(76, 5, 25, 0.94)'
                : 'rgba(46, 16, 101, 0.94)',
            border:
              latestBanner.kind === 'INVALIDATED'
                ? '1px solid #f43f5e'
                : '1px solid #a78bfa',
            boxShadow: '0 8px 30px rgba(0,0,0,0.6)',
            fontSize: 12,
            fontWeight: 600,
          }}
        >
          {latestBanner.kind === 'INVALIDATED' ? (
            <AlertTriangle size={15} color="#fda4af" />
          ) : (
            <ArrowRightLeft size={15} color="#ddd6fe" />
          )}
          <span>{latestBanner.text}</span>
        </div>
      )}

      {/* Top-Left Map Overlay Controls */}
      <div
        style={{
          position: 'absolute',
          top: 12,
          left: 12,
          zIndex: 450,
          display: 'flex',
          flexDirection: 'column',
          gap: 6,
        }}
      >
        <div style={{ display: 'flex', gap: 6 }}>
          <button
            className={`btn ${showGraph ? 'btn-active' : ''}`}
            onClick={() => setShowGraph((s) => !s)}
            title="Toggle Road & Bridge Graph"
          >
            <Layers size={13} /> Corridor Grid
          </button>
          <button
            className={`btn ${showAerial ? 'btn-active' : ''}`}
            onClick={() => setShowAerial((s) => !s)}
            title="Toggle Low-Altitude UAV Skyways"
          >
            UAV Skyways
          </button>
        </div>

        {mapClickMode !== 'INSPECT' && (
          <div
            className="badge badge-rose"
            style={{ padding: '5px 8px', background: 'rgba(76, 5, 25, 0.9)' }}
          >
            <Crosshair size={12} /> Click map to inject: {mapClickMode.replace('_', ' ')}
          </div>
        )}
      </div>

      {/* Bottom-Left Tactical Legend */}
      <div
        className="card"
        style={{
          position: 'absolute',
          bottom: 14,
          left: 12,
          zIndex: 450,
          padding: '8px 10px',
          fontSize: 10,
          background: 'rgba(4, 8, 18, 0.88)',
          backdropFilter: 'blur(6px)',
          display: 'grid',
          gridTemplateColumns: 'repeat(2, auto)',
          gap: '4px 12px',
        }}
      >
        <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
          <span style={{ width: 9, height: 9, borderRadius: 2, background: '#f59e0b' }} /> Truck Route
        </span>
        <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
          <span style={{ width: 9, height: 9, borderRadius: '50%', background: '#22d3ee' }} /> VTOL Drone
        </span>
        <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
          <span style={{ width: 9, height: 9, borderRadius: 2, background: '#10b981' }} /> Amphib Rover
        </span>
        <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
          <span style={{ width: 9, height: 9, borderRadius: '50%', background: '#f43f5e' }} /> SOS / Invalidated
        </span>
        <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
          <span style={{ width: 9, height: 9, borderRadius: '50%', border: '1.5px solid #a78bfa' }} /> Handoff Hub
        </span>
        <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
          <span style={{ width: 9, height: 9, borderRadius: 2, background: 'rgba(59,130,246,0.5)', border: '1px solid #60a5fa' }} /> Risk Polygon
        </span>
      </div>
    </div>
  );
}
