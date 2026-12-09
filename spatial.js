/**
 * Geospatial geometry, dynamic hazard risk polygon construction,
 * segment-polygon intersection detection, and cost-aware multi-modal A* router.
 */

const EARTH_RADIUS_KM = 6371;

export function toRad(deg) {
  return (deg * Math.PI) / 180;
}

export function haversineKm(a, b) {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function interpolateCoord(a, b, t) {
  return {
    lat: a.lat + (b.lat - a.lat) * t,
    lng: a.lng + (b.lng - a.lng) * t,
  };
}

/**
 * Generates an organic directional GeoJSON polygon ring ([lng, lat][])
 * stretched along wind/drift bearing so hazard risk layers look realistic and shift dynamically.
 */
export function buildRiskPolygonRing({
  centerLat,
  centerLng,
  radiusKm,
  windDeg = 270,
  driftFactor = 0.25,
  vertices = 14,
  jitterSeed = 1,
}) {
  const ring = [];
  const latScale = 1 / 111.32;
  const lngScale = 1 / (111.32 * Math.cos(toRad(centerLat)));
  const windRad = toRad(windDeg);

  for (let i = 0; i < vertices; i++) {
    const angle = (i / vertices) * Math.PI * 2;
    const harmonic =
      1 +
      0.12 * Math.sin(angle * 3 + jitterSeed) +
      0.08 * Math.cos(angle * 2 - jitterSeed * 1.7);
    const alignment = Math.cos(angle - windRad);
    const directionalStretch = 1 + (alignment > 0 ? alignment * driftFactor : alignment * 0.1);
    const r = radiusKm * harmonic * directionalStretch;

    const dLat = Math.sin(angle) * r * latScale;
    const dLng = Math.cos(angle) * r * lngScale;
    ring.push([Number((centerLng + dLng).toFixed(6)), Number((centerLat + dLat).toFixed(6))]);
  }
  ring.push(ring[0]);
  return ring;
}

/**
 * Ray-casting point-in-polygon test.
 * point = { lat, lng }, ring = [[lng, lat], ...]
 */
export function pointInPolygon(point, ring) {
  let inside = false;
  const x = point.lng;
  const y = point.lat;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];

    const intersect =
      yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function orient(p, q, r) {
  const val = (q.lat - p.lat) * (r.lng - q.lng) - (q.lng - p.lng) * (r.lat - q.lat);
  if (Math.abs(val) < 1e-11) return 0;
  return val > 0 ? 1 : 2;
}

function onSegment(p, q, r) {
  return (
    q.lng <= Math.max(p.lng, r.lng) + 1e-11 &&
    q.lng >= Math.min(p.lng, r.lng) - 1e-11 &&
    q.lat <= Math.max(p.lat, r.lat) + 1e-11 &&
    q.lat >= Math.min(p.lat, r.lat) - 1e-11
  );
}

export function segmentsIntersect(p1, q1, p2, q2) {
  const o1 = orient(p1, q1, p2);
  const o2 = orient(p1, q1, q2);
  const o3 = orient(p2, q2, p1);
  const o4 = orient(p2, q2, q1);

  if (o1 !== o2 && o3 !== o4) return true;
  if (o1 === 0 && onSegment(p1, p2, q1)) return true;
  if (o2 === 0 && onSegment(p1, q2, q1)) return true;
  if (o3 === 0 && onSegment(p2, p1, q2)) return true;
  if (o4 === 0 && onSegment(p2, q1, q2)) return true;
  return false;
}

/**
 * Checks whether line segment (a -> b) intersects a polygon ring.
 */
export function segmentIntersectsPolygon(a, b, ring) {
  if (!ring || ring.length < 3) return false;
  if (pointInPolygon(a, ring) || pointInPolygon(b, ring)) return true;
  const mid = interpolateCoord(a, b, 0.5);
  if (pointInPolygon(mid, ring)) return true;

  for (let i = 0; i < ring.length - 1; i++) {
    const p2 = { lng: ring[i][0], lat: ring[i][1] };
    const q2 = { lng: ring[i + 1][0], lat: ring[i + 1][1] };
    if (segmentsIntersect(a, b, p2, q2)) return true;
  }
  return false;
}

/**
 * Evaluates how a hazard feature affects a given vehicle modality.
 * Returns { blocked: boolean, penaltyMultiplier: number, reason: string | null }
 */
export function evaluateModalityVsHazard(mode, hazardProps) {
  const { hazardType, severity, windShearKt = 0 } = hazardProps;

  if (hazardType === 'BRIDGE_COLLAPSE') {
    if (mode === 'drone') {
      return { blocked: false, penaltyMultiplier: 1.05, reason: null };
    }
    if (severity === 'CRITICAL' || severity === 'HIGH') {
      return {
        blocked: true,
        penaltyMultiplier: Infinity,
        reason: `Structural bridge collapse blocks ${mode} surface crossing`,
      };
    }
  }

  if (hazardType === 'FLASH_FLOOD') {
    if (mode === 'truck') {
      if (severity === 'CRITICAL') {
        return {
          blocked: true,
          penaltyMultiplier: Infinity,
          reason: 'Deep flash flood (>1.2m) submerges truck roadway',
        };
      }
      if (severity === 'HIGH') {
        return {
          blocked: true,
          penaltyMultiplier: Infinity,
          reason: 'High-velocity floodwater exceeds truck axle clearance',
        };
      }
      return { blocked: false, penaltyMultiplier: 1.8, reason: 'Standing water caution' };
    }
    if (mode === 'rover') {
      if (severity === 'CRITICAL') {
        return {
          blocked: false,
          penaltyMultiplier: 2.3,
          reason: 'Amphibious UGV fording flood zone at reduced speed',
        };
      }
      return { blocked: false, penaltyMultiplier: 1.35, reason: 'Amphibious mode active' };
    }
    if (mode === 'drone') {
      return { blocked: false, penaltyMultiplier: 1.05, reason: null };
    }
  }

  if (hazardType === 'TOXIC_PLUME' || hazardType === 'WILDFIRE_SMOKE') {
    if (severity === 'CRITICAL') {
      return {
        blocked: true,
        penaltyMultiplier: Infinity,
        reason: `CRITICAL ${hazardType} thermal/chemical exclusion zone`,
      };
    }
    if (severity === 'HIGH') {
      return {
        blocked: mode === 'truck',
        penaltyMultiplier: mode === 'truck' ? Infinity : 2.6,
        reason: `HIGH ${hazardType} respiratory/visibility hazard`,
      };
    }
    return { blocked: false, penaltyMultiplier: 1.6, reason: 'Smoke/plume periphery' };
  }

  if (hazardType === 'SEVERE_STORM') {
    if (mode === 'drone' && (severity === 'CRITICAL' || windShearKt >= 42)) {
      return {
        blocked: true,
        penaltyMultiplier: Infinity,
        reason: `Extreme wind shear (${Math.round(windShearKt)} kt) exceeds VTOL envelope`,
      };
    }
    if (mode === 'drone' && severity === 'HIGH') {
      return { blocked: false, penaltyMultiplier: 2.5, reason: 'High crosswind battery drain' };
    }
    return {
      blocked: false,
      penaltyMultiplier: severity === 'CRITICAL' ? 2.1 : 1.4,
      reason: 'Storm visibility drag',
    };
  }

  if (hazardType === 'GPS_BLACKOUT') {
    // Drones rely heavily on GNSS without optical fallback in dense blackout
    if (mode === 'drone' && severity === 'CRITICAL') {
      return {
        blocked: false,
        penaltyMultiplier: 2.2,
        reason: 'GNSS denied — switching to visual-inertial dead reckoning',
      };
    }
    return { blocked: false, penaltyMultiplier: 1.45, reason: 'Degraded telemetry confidence' };
  }

  return { blocked: false, penaltyMultiplier: 1.2, reason: null };
}

/**
 * Checks an entire coordinate polyline against a GeoJSON FeatureCollection of hazard polygons.
 */
export function auditRouteAgainstHazards(coords, mode, hazardCollection, edgeIds = [], blockedEdges = new Set()) {
  const hits = [];

  for (const eid of edgeIds) {
    if (blockedEdges.has(eid) && mode !== 'drone') {
      hits.push({
        hazardId: `STRUCT-${eid}`,
        hazardType: 'BRIDGE_COLLAPSE',
        severity: 'CRITICAL',
        segmentIndex: 0,
        point: coords[Math.floor(coords.length / 2)] || coords[0],
        reason: `Infrastructure edge ${eid} structurally severed`,
        sources: ['STRUCTURAL_SENSOR', 'SENTINEL'],
      });
    }
  }

  if (!coords || coords.length < 2 || !hazardCollection?.features?.length) {
    return { valid: hits.length === 0, hits };
  }

  for (let i = 0; i < coords.length - 1; i++) {
    const a = coords[i];
    const b = coords[i + 1];
    for (const feature of hazardCollection.features) {
      const ring = feature.geometry?.coordinates?.[0];
      if (!ring) continue;
      if (segmentIntersectsPolygon(a, b, ring)) {
        const verdict = evaluateModalityVsHazard(mode, feature.properties);
        if (verdict.blocked) {
          hits.push({
            hazardId: feature.properties.id,
            hazardType: feature.properties.hazardType,
            severity: feature.properties.severity,
            segmentIndex: i,
            point: interpolateCoord(a, b, 0.5),
            reason: verdict.reason,
            sources: feature.properties.sources || ['SENTINEL'],
          });
        }
      }
    }
  }

  return { valid: hits.length === 0, hits };
}

/**
 * Cost-aware A* spatial router across the multi-modal emergency graph.
 */
export function findOptimalRoute({
  nodesById,
  adjacency,
  startNodeId,
  endNodeId,
  mode,
  speedKmh,
  hazardCollection,
  blockedEdges = new Set(),
  avoidHazardPenalty = 1.0,
}) {
  if (!nodesById[startNodeId] || !nodesById[endNodeId]) return null;
  if (startNodeId === endNodeId) {
    const n = nodesById[startNodeId];
    return {
      nodeIds: [startNodeId],
      edgeIds: [],
      coords: [{ lat: n.lat, lng: n.lng, nodeId: startNodeId }],
      distanceKm: 0,
      etaMinutes: 0,
      riskScore: 0,
      hazardsCrossed: [],
    };
  }

  const endNode = nodesById[endNodeId];
  const openSet = new Set([startNodeId]);
  const cameFrom = new Map();
  const gScore = new Map([[startNodeId, 0]]);
  const fScore = new Map([[startNodeId, haversineKm(nodesById[startNodeId], endNode)]]);
  const distAcc = new Map([[startNodeId, 0]]);
  const riskAcc = new Map([[startNodeId, 0]]);
  const hazardHitsAcc = new Map([[startNodeId, []]]);

  while (openSet.size > 0) {
    let current = null;
    let lowestF = Infinity;
    for (const id of openSet) {
      const f = fScore.get(id) ?? Infinity;
      if (f < lowestF) {
        lowestF = f;
        current = id;
      }
    }

    if (current === endNodeId) {
      const nodeIds = [];
      const edgeIds = [];
      let curr = current;
      while (curr) {
        nodeIds.unshift(curr);
        const prev = cameFrom.get(curr);
        if (prev) {
          edgeIds.unshift(prev.edgeId);
          curr = prev.nodeId;
        } else {
          curr = null;
        }
      }

      const distanceKm = Number((distAcc.get(endNodeId) || 0).toFixed(2));
      const costKm = gScore.get(endNodeId) || distanceKm;
      const etaMinutes = Number(((costKm / Math.max(15, speedKmh)) * 60).toFixed(1));
      const coords = nodeIds.map((id) => ({
        lat: nodesById[id].lat,
        lng: nodesById[id].lng,
        nodeId: id,
      }));

      return {
        nodeIds,
        edgeIds,
        coords,
        distanceKm,
        etaMinutes,
        riskScore: Number((riskAcc.get(endNodeId) || 0).toFixed(2)),
        hazardsCrossed: hazardHitsAcc.get(endNodeId) || [],
      };
    }

    openSet.delete(current);
    const neighbors = adjacency.get(current) || [];

    for (const edge of neighbors) {
      if (!edge.modes.includes(mode)) continue;
      if (blockedEdges.has(edge.id) && mode !== 'drone') continue;

      const a = nodesById[current];
      const b = nodesById[edge.to];
      let multiplier = edge.baseCostFactor || 1.0;
      let edgeRisk = 0;
      const crossed = [];

      if (hazardCollection?.features?.length) {
        for (const feat of hazardCollection.features) {
          const ring = feat.geometry?.coordinates?.[0];
          if (!ring) continue;
          if (segmentIntersectsPolygon(a, b, ring)) {
            const verdict = evaluateModalityVsHazard(mode, feat.properties);
            if (verdict.blocked) {
              multiplier = Infinity;
              break;
            }
            if (verdict.penaltyMultiplier > 1) {
              multiplier *= verdict.penaltyMultiplier * avoidHazardPenalty;
              edgeRisk += verdict.penaltyMultiplier * 15;
              crossed.push(feat.properties.id);
            }
          }
        }
      }

      if (!Number.isFinite(multiplier)) continue;

      const edgeDist = edge.distanceKm;
      const tentativeG = (gScore.get(current) ?? Infinity) + edgeDist * multiplier;

      if (tentativeG < (gScore.get(edge.to) ?? Infinity)) {
        cameFrom.set(edge.to, { nodeId: current, edgeId: edge.id });
        gScore.set(edge.to, tentativeG);
        distAcc.set(edge.to, (distAcc.get(current) || 0) + edgeDist);
        riskAcc.set(edge.to, (riskAcc.get(current) || 0) + edgeRisk);
        hazardHitsAcc.set(edge.to, [
          ...new Set([...(hazardHitsAcc.get(current) || []), ...crossed]),
        ]);
        fScore.set(edge.to, tentativeG + haversineKm(b, endNode));
        openSet.add(edge.to);
      }
    }
  }

  return null;
}
