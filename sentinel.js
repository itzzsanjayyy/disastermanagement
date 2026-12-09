import { TOPICS } from '../bus.js';
import {
  auditRouteAgainstHazards,
  buildRiskPolygonRing,
  haversineKm,
} from '../spatial.js';

const OPEN_METEO_URL =
  'https://api.open-meteo.com/v1/forecast?latitude=37.7749&longitude=-122.4194&current=temperature_2m,precipitation,weather_code,wind_speed_10m,wind_direction_10m,wind_gusts_10m&wind_speed_unit=kn&timezone=auto';

const WEATHER_LABELS = {
  0: 'Clear Sky',
  1: 'Mainly Clear',
  2: 'Partly Cloudy',
  3: 'Overcast',
  45: 'Coastal Fog',
  48: 'Dense Rime Fog',
  51: 'Light Drizzle',
  61: 'Rain Showers',
  63: 'Moderate Rain',
  65: 'Heavy Downpour',
  80: 'Squall Showers',
  95: 'Thunderstorm Cell',
};

/**
 * Hazards & Telemetry Sentinel Agent
 *
 * Role:
 *  - Ingests Live Weather API (Open-Meteo), Crowdsourced SOS Reports, and Vehicle GPS Telemetry.
 *  - Continuously updates the Dynamic Hazard Risk Polygon Layer (GeoJSON FeatureCollection).
 *  - Audits active fleet trajectories and broadcasts `ROUTE_INVALIDATED` events on SwarmBus.
 */
export class SentinelAgent {
  constructor({ bus, graph }) {
    this.bus = bus;
    this.graph = graph;

    this.chaosIntensity = 0.22; // 0.0 - 1.0 slider
    this.weather = {
      source: 'Open-Meteo Live API',
      status: 'INITIALIZING',
      temperatureC: 14.2,
      windSpeedKt: 13.5,
      windGustsKt: 21.0,
      windDirectionDeg: 285,
      precipitationMm: 0.4,
      weatherCode: 2,
      condition: 'Partly Cloudy',
      lastUpdated: new Date().toISOString(),
    };

    // Active hazard epicenters (baseline + chaos-injected)
    this.hazardSeeds = [
      {
        id: 'HZ-MARINA-SURGE',
        name: 'Marina Coastal Surge',
        hazardType: 'FLASH_FLOOD',
        lat: 37.8045,
        lng: -122.435,
        baseRadiusKm: 0.72,
        baseSeverity: 'HIGH',
        sources: ['OPEN_METEO', 'SOS_CROWD'],
        createdAt: Date.now(),
        ttlMs: null, // persistent baseline threat
        driftSeed: 1.4,
      },
      {
        id: 'HZ-OAK-SMOKE',
        name: 'Industrial Thermal Plume',
        hazardType: 'WILDFIRE_SMOKE',
        lat: 37.811,
        lng: -122.299,
        baseRadiusKm: 0.62,
        baseSeverity: 'MODERATE',
        sources: ['NOAA_SAT', 'VEHICLE_GPS'],
        createdAt: Date.now(),
        ttlMs: null,
        driftSeed: 3.1,
      },
    ];

    this.blockedEdges = new Set();
    this.sosReports = [];
    this.gpsHealth = {
      activeNodes: 8,
      avgSignalPct: 96,
      packetRateHz: 8,
      anomalies: 0,
    };

    this.hazardCollection = { type: 'FeatureCollection', features: [] };
    this.recentInvalidations = new Map(); // routeId -> lastInvalidatedEpoch
    this.weatherTimer = null;
  }

  start() {
    this.pollLiveWeather();
    this.weatherTimer = setInterval(() => this.pollLiveWeather(), 30000);
    this.recomputeHazardLayer();
  }

  stop() {
    if (this.weatherTimer) clearInterval(this.weatherTimer);
  }

  async pollLiveWeather() {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 4500);
      const res = await fetch(OPEN_METEO_URL, { signal: controller.signal });
      clearTimeout(timer);

      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const cur = data.current || {};

      this.weather = {
        source: 'Open-Meteo Live API',
        status: 'LIVE_CONNECTED',
        temperatureC: cur.temperature_2m ?? 14.5,
        windSpeedKt: Number((cur.wind_speed_10m ?? 12).toFixed(1)),
        windGustsKt: Number((cur.wind_gusts_10m ?? 19).toFixed(1)),
        windDirectionDeg: cur.wind_direction_10m ?? 275,
        precipitationMm: cur.precipitation ?? 0,
        weatherCode: cur.weather_code ?? 2,
        condition: WEATHER_LABELS[cur.weather_code] || 'Dynamic Marine Layer',
        lastUpdated: new Date().toISOString(),
      };
    } catch {
      // Graceful offline fallback modulated slightly so telemetry stays realistic
      this.weather = {
        ...this.weather,
        status: 'SIMULATED_FALLBACK',
        windSpeedKt: Number((12 + this.chaosIntensity * 28 + Math.sin(Date.now() / 7000) * 2).toFixed(1)),
        windGustsKt: Number((18 + this.chaosIntensity * 38).toFixed(1)),
        precipitationMm: Number((this.chaosIntensity * 14.5).toFixed(1)),
        condition:
          this.chaosIntensity > 0.65
            ? 'Severe Squall Warning'
            : this.chaosIntensity > 0.35
            ? 'Heavy Rain & Gusts'
            : 'Marine Layer / Breezy',
        lastUpdated: new Date().toISOString(),
      };
    }

    this.bus.publish(
      TOPICS.TELEMETRY_WEATHER,
      this.getEffectiveWeather(),
      { agent: 'SentinelAgent', severity: this.getEffectiveWeather().windGustsKt > 40 ? 'WARN' : 'INFO' }
    );
  }

  /**
   * Combines real Open-Meteo readings with the live Chaos Intensity Slider
   * so chaos slider visibly impacts wind shear, storm cells, and polygon drift!
   */
  getEffectiveWeather() {
    const chaosWindBoost = this.chaosIntensity * 36;
    const chaosPrecipBoost = this.chaosIntensity * 18.5;
    const windSpeedKt = Number((this.weather.windSpeedKt + chaosWindBoost * 0.7).toFixed(1));
    const windGustsKt = Number((this.weather.windGustsKt + chaosWindBoost).toFixed(1));
    const precipitationMm = Number((this.weather.precipitationMm + chaosPrecipBoost).toFixed(1));

    return {
      ...this.weather,
      effectiveWindSpeedKt: windSpeedKt,
      effectiveWindGustsKt: windGustsKt,
      effectivePrecipitationMm: precipitationMm,
      chaosIntensity: this.chaosIntensity,
    };
  }

  setChaosIntensity(value) {
    this.chaosIntensity = Math.max(0, Math.min(1, Number(value)));
    this.recomputeHazardLayer();
    this.bus.publish(
      TOPICS.TELEMETRY_WEATHER,
      this.getEffectiveWeather(),
      { agent: 'SentinelAgent', severity: this.chaosIntensity > 0.65 ? 'WARN' : 'INFO' }
    );
  }

  ingestSosReport(sos) {
    this.sosReports.push(sos);
    if (this.sosReports.length > 60) this.sosReports.shift();

    // Cluster check: if 2+ active SOS reports sit within 1.4km without a hazard seed nearby, Sentinel synthesizes a crowd-sourced caution zone
    const nearbySos = this.sosReports.filter(
      (s) => s.status !== 'RESOLVED' && haversineKm(s, sos) < 1.4
    );
    if (nearbySos.length >= 2) {
      const existing = this.hazardSeeds.find((h) => haversineKm(h, sos) < 1.3);
      if (!existing) {
        this.addHazardSeed({
          id: `HZ-SOS-${Date.now().toString().slice(-4)}`,
          name: `Crowdsourced SOS Cluster (${sos.sector || 'Metro'})`,
          hazardType: sos.hazardHint || 'FLASH_FLOOD',
          lat: sos.lat,
          lng: sos.lng,
          baseRadiusKm: 0.75,
          baseSeverity: 'HIGH',
          sources: ['SOS_CROWD', 'SENTINEL_FUSION'],
          ttlMs: 120000,
        });
      } else if (!existing.sources.includes('SOS_CROWD')) {
        existing.sources.push('SOS_CROWD');
      }
    }
  }

  ingestGpsBatch(vehicles) {
    let totalSignal = 0;
    let anomalies = 0;
    const blackoutZones = this.hazardSeeds.filter((h) => h.hazardType === 'GPS_BLACKOUT');

    for (const v of vehicles) {
      let sig = 97 - this.chaosIntensity * 22;
      for (const bz of blackoutZones) {
        if (haversineKm(v, bz) < bz.baseRadiusKm * (1 + this.chaosIntensity)) {
          sig -= 48;
          anomalies += 1;
        }
      }
      totalSignal += Math.max(18, Math.min(100, sig));
    }

    this.gpsHealth = {
      activeNodes: vehicles.length,
      avgSignalPct: Math.round(totalSignal / Math.max(1, vehicles.length)),
      packetRateHz: vehicles.length,
      anomalies,
    };
  }

  addHazardSeed(seed) {
    const newSeed = {
      createdAt: Date.now(),
      ttlMs: 150000,
      driftSeed: Math.random() * 5,
      sources: ['CHAOS_SIM', 'SENTINEL'],
      ...seed,
    };
    this.hazardSeeds.push(newSeed);
    this.recomputeHazardLayer();
    return newSeed;
  }

  blockEdge(edgeId, bridgeNodeId) {
    this.blockedEdges.add(edgeId);
    const node = this.graph.nodesById[bridgeNodeId];
    if (node) {
      this.addHazardSeed({
        id: `HZ-COLLAPSE-${edgeId}`,
        name: `${node.name} Structural Collapse`,
        hazardType: 'BRIDGE_COLLAPSE',
        lat: node.lat,
        lng: node.lng,
        baseRadiusKm: 0.55,
        baseSeverity: 'CRITICAL',
        sources: ['STRUCTURAL_SENSOR', 'VEHICLE_GPS'],
        ttlMs: 180000,
      });
    }
  }

  resetChaos() {
    this.chaosIntensity = 0.18;
    this.blockedEdges.clear();
    this.hazardSeeds = this.hazardSeeds.filter((h) => h.ttlMs === null);
    this.recomputeHazardLayer();
  }

  /**
   * Rebuilds the GeoJSON Dynamic Hazard Risk Polygon Layer from:
   *  - Active hazard seeds
   *  - Live weather wind & precipitation multipliers
   *  - Chaos intensity scaling & GPS uncertainty buffer
   */
  recomputeHazardLayer() {
    const now = Date.now();
    // Prune expired transient hazards
    this.hazardSeeds = this.hazardSeeds.filter((h) => !h.ttlMs || now - h.createdAt < h.ttlMs);

    const effWeather = this.getEffectiveWeather();
    const gpsUncertaintyBonus = this.gpsHealth.anomalies > 0 ? 1.25 : 1.0;
    const scaleFactor = (0.85 + this.chaosIntensity * 0.95) * gpsUncertaintyBonus;
    const features = [];

    for (const seed of this.hazardSeeds) {
      const pulse = 1 + 0.04 * Math.sin(now / 2200 + seed.driftSeed);
      const coreRadius = seed.baseRadiusKm * scaleFactor * pulse;
      const outerRadius = coreRadius * 1.55;

      // Determine dynamic severity escalation from Chaos Slider & Live Weather
      let coreSeverity = seed.baseSeverity;
      if (this.chaosIntensity >= 0.7 && seed.baseSeverity === 'HIGH') {
        coreSeverity = 'CRITICAL';
      } else if (this.chaosIntensity >= 0.5 && seed.baseSeverity === 'MODERATE') {
        coreSeverity = 'HIGH';
      }

      const outerSeverity = coreSeverity === 'CRITICAL' ? 'HIGH' : 'MODERATE';

      // Outer buffer risk polygon
      features.push({
        type: 'Feature',
        properties: {
          id: `${seed.id}-BUFFER`,
          parentId: seed.id,
          name: `${seed.name} (Risk Buffer)`,
          hazardType: seed.hazardType,
          severity: outerSeverity,
          tier: 'BUFFER',
          radiusKm: Number(outerRadius.toFixed(2)),
          confidence: Number((0.78 - this.chaosIntensity * 0.08).toFixed(2)),
          windShearKt: effWeather.effectiveWindGustsKt,
          sources: seed.sources,
        },
        geometry: {
          type: 'Polygon',
          coordinates: [
            buildRiskPolygonRing({
              centerLat: seed.lat,
              centerLng: seed.lng,
              radiusKm: outerRadius,
              windDeg: effWeather.windDirectionDeg,
              driftFactor: 0.28,
              jitterSeed: seed.driftSeed + 0.7,
            }),
          ],
        },
      });

      // Inner core risk polygon
      features.push({
        type: 'Feature',
        properties: {
          id: seed.id,
          parentId: seed.id,
          name: seed.name,
          hazardType: seed.hazardType,
          severity: coreSeverity,
          tier: 'CORE',
          radiusKm: Number(coreRadius.toFixed(2)),
          confidence: Number((0.94 - (this.gpsHealth.anomalies > 0 ? 0.12 : 0)).toFixed(2)),
          windShearKt: effWeather.effectiveWindGustsKt,
          sources: seed.sources,
        },
        geometry: {
          type: 'Polygon',
          coordinates: [
            buildRiskPolygonRing({
              centerLat: seed.lat,
              centerLng: seed.lng,
              radiusKm: coreRadius,
              windDeg: effWeather.windDirectionDeg,
              driftFactor: 0.2,
              jitterSeed: seed.driftSeed,
            }),
          ],
        },
      });
    }

    this.hazardCollection = {
      type: 'FeatureCollection',
      updatedAt: new Date().toISOString(),
      features,
    };

    this.bus.publish(TOPICS.HAZARD_LAYER, this.hazardCollection, {
      agent: 'SentinelAgent',
      severity: 'INFO',
    });

    return this.hazardCollection;
  }

  /**
   * Audits all active vehicle routes against the updated Dynamic Hazard Risk Polygon Layer
   * and broadcasts `ROUTE_INVALIDATED` events whenever an active route intersects a blocking hazard.
   */
  auditActiveRoutes(vehicles) {
    const now = Date.now();
    const invalidations = [];

    for (const v of vehicles) {
      if (!v.activeRoute || v.activeRoute.coords.length < 2) continue;
      if (v.status === 'IDLE' || v.status === 'TRANSFERRING') continue;

      // Slice remaining route from current waypoint index forward
      const remainingCoords = [
        { lat: v.lat, lng: v.lng },
        ...v.activeRoute.coords.slice(v.waypointIndex),
      ];
      const remainingEdges = (v.activeRoute.edgeIds || []).slice(Math.max(0, v.waypointIndex - 1));

      const audit = auditRouteAgainstHazards(
        remainingCoords,
        v.mode,
        this.hazardCollection,
        remainingEdges,
        this.blockedEdges
      );

      if (!audit.valid && audit.hits.length > 0) {
        const lastTime = this.recentInvalidations.get(v.activeRoute.id) || 0;
        if (now - lastTime < 3500) continue; // Debounce duplicate triggers for same route instance

        this.recentInvalidations.set(v.activeRoute.id, now);
        const primaryHit = audit.hits[0];

        const payload = {
          eventType: 'ROUTE_INVALIDATED',
          routeId: v.activeRoute.id,
          vehicleId: v.id,
          callsign: v.callsign,
          mode: v.mode,
          missionId: v.missionId,
          hazardId: primaryHit.hazardId,
          hazardType: primaryHit.hazardType,
          severity: primaryHit.severity,
          reason: primaryHit.reason,
          intersectedPoint: primaryHit.point,
          sources: primaryHit.sources,
          invalidatedCoords: remainingCoords,
          detectedAt: new Date().toISOString(),
        };

        this.bus.publish(TOPICS.ROUTE_INVALIDATED, payload, {
          agent: 'SentinelAgent',
          severity: 'CRITICAL',
        });
        invalidations.push(payload);
      }
    }

    return invalidations;
  }
}
