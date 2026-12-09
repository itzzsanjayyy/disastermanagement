import React from 'react';
import {
  Cpu,
  Route,
  Radio,
  CloudRain,
  Monitor,
  ShieldAlert,
  ArrowRight,
  CheckCircle2,
} from 'lucide-react';

const STACK_PILLARS = [
  {
    title: '1. Agent Orchestration',
    icon: Cpu,
    color: '#22d3ee',
    implemented: 'Typed Event-Driven Actor Swarm (SwarmBus Pub/Sub) with SentinelAgent, PathfinderAgent, DispatcherAgent & AuditorAgent',
    recommended: 'NATS JetStream / Apache Kafka for durable topic partitioning + Temporal.io or LangGraph for stateful multi-agent sagas & handoff compensation',
    topics: ['sentinel.hazard_layer', 'ROUTE_INVALIDATED', 'swarm.routing', 'swarm.handoff', 'swarm.decisions'],
  },
  {
    title: '2. Spatial Routing & Risk Polygons',
    icon: Route,
    color: '#10b981',
    implemented: 'Multi-Modal Cost-Aware A* Graph Router + Ray-Casting Segment-Polygon Intersection & Dynamic Wind-Shifted GeoJSON Polygons',
    recommended: 'PostGIS + pgRouting / Valhalla / OSRM for continental road graphs, combined with Uber H3 hexagonal spatial indexing for O(1) hazard risk lookups',
    topics: ['Road / Bridge / Amphibious / UAV Skyway Graph', 'Segment-Polygon Intersection Audit'],
  },
  {
    title: '3. Realtime Streaming',
    icon: Radio,
    color: '#a78bfa',
    implemented: 'Bi-directional WebSocket Server (`ws`) streaming 1.6Hz GPS telemetry ticks, live GeoJSON polygon diffs, and instant `ROUTE_INVALIDATED` alerts',
    recommended: 'Redis Streams / Apache Flink CEP for windowed SOS clustering + WebSockets / SSE behind Envoy with backpressure & delta compression',
    topics: ['INIT_STATE', 'STATE_TICK (600ms)', 'SWARM_EVENT (Zero-Latency Push)'],
  },
  {
    title: '4. External Data Feeds',
    icon: CloudRain,
    color: '#f59e0b',
    implemented: 'Live Open-Meteo Forecast API (wind speed, gusts, bearing, precip, temp) + Crowdsourced SOS Webhook Ingestion + Fleet GPS Telemetry',
    recommended: 'NOAA/NWS CAP Weather Alerts, NASA FIRMS Wildfire Thermal Feeds, AIS/ADS-B Traffic, and FirstNet / 911 CAD SOS Streams',
    topics: ['telemetry.weather', 'telemetry.sos', 'telemetry.gps'],
  },
  {
    title: '5. Frontend Command UI',
    icon: Monitor,
    color: '#fb7185',
    implemented: 'React 18 + Vite + Leaflet Dark Tactical Map + Interactive Chaos Injection Simulator + Explainable AI (XAI) Decision Inspector',
    recommended: 'Deck.gl / Mapbox GL JS (or MapLibre GL) for 60fps WebGL 10k+ vehicle & 3D terrain rendering + WebWorkers for off-thread GeoJSON parsing',
    topics: ['Chaos Slider & Triggers', 'Multi-Modal Handoff Tracker', 'XAI Counterfactuals'],
  },
];

export default function ArchitectureView({ stats, weather, gpsHealth, hazardLayer }) {
  const counts = stats?.topicCounts || {};

  return (
    <div style={{ flex: 1, overflowY: 'auto', padding: '20px 26px', maxWidth: 1360, margin: '0 auto', width: '100%' }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 18, flexWrap: 'wrap', gap: 12 }}>
        <div>
          <div className="badge badge-cyan" style={{ marginBottom: 6 }}>
            MULTI-AGENT SWARM ARCHITECTURE BLUEPRINT
          </div>
          <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700, letterSpacing: '-0.02em' }}>
            AEGIS-SWARM // Sentinel-Driven Autonomous Logistics & Emergency Mesh
          </h1>
          <p style={{ margin: '6px 0 0', fontSize: 13, color: 'var(--text-secondary)', maxWidth: 820 }}>
            Live topology showing how the <strong>Hazards &amp; Telemetry Sentinel Agent</strong> fuses external weather APIs,
            crowdsourced SOS reports, and vehicle GPS telemetry to maintain the dynamic hazard risk polygon layer and emit{' '}
            <code style={{ color: '#fda4af' }}>ROUTE_INVALIDATED</code> events across the swarm.
          </p>
        </div>

        <div className="card" style={{ display: 'flex', gap: 16, padding: '10px 14px' }}>
          <div>
            <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>ACTIVE POLYGONS</div>
            <div className="font-mono" style={{ fontSize: 16, fontWeight: 700, color: '#60a5fa' }}>
              {hazardLayer?.features?.length || 0}
            </div>
          </div>
          <div>
            <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>ROUTE_INVALIDATED</div>
            <div className="font-mono" style={{ fontSize: 16, fontWeight: 700, color: '#fb7185' }}>
              {counts.ROUTE_INVALIDATED || 0}
            </div>
          </div>
          <div>
            <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>SWARM REROUTES</div>
            <div className="font-mono" style={{ fontSize: 16, fontWeight: 700, color: '#22d3ee' }}>
              {counts['swarm.routing'] || 0}
            </div>
          </div>
          <div>
            <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>HANDOFFS</div>
            <div className="font-mono" style={{ fontSize: 16, fontWeight: 700, color: '#a78bfa' }}>
              {stats?.handoffsScheduled || 0}
            </div>
          </div>
        </div>
      </div>

      {/* Interactive Live Pipeline Diagram */}
      <div className="card" style={{ padding: 16, marginBottom: 20, background: 'rgba(10, 17, 32, 0.9)' }}>
        <div className="section-header" style={{ marginBottom: 12 }}>
          <span>Live Multi-Agent Dataflow &amp; Event Bus Topology</span>
          <span className="font-mono" style={{ fontSize: 10, color: '#6ee7b7' }}>
            Weather Feed: {weather?.status} | GPS Rate: {gpsHealth?.packetRateHz || 8} Hz
          </span>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr auto 1.2fr auto 1.2fr auto 1fr',
            alignItems: 'center',
            gap: 10,
          }}
        >
          {/* Col 1: External Feeds */}
          <div className="card" style={{ borderColor: 'rgba(245, 158, 11, 0.35)' }}>
            <div className="badge badge-amber" style={{ marginBottom: 6 }}>External Feeds</div>
            <div style={{ fontSize: 11.5, lineHeight: 1.6 }}>
              <div>• Open-Meteo Live Weather</div>
              <div>• Crowdsourced SOS Reports</div>
              <div>• Fleet GPS Telemetry</div>
              <div>• Chaos Simulator Injections</div>
            </div>
          </div>

          <ArrowRight size={18} color="#64748b" />

          {/* Col 2: Sentinel Agent */}
          <div className="card" style={{ borderColor: 'rgba(244, 63, 94, 0.45)', background: 'rgba(76, 5, 25, 0.25)' }}>
            <div className="badge badge-rose" style={{ marginBottom: 6 }}>
              <ShieldAlert size={11} /> SentinelAgent
            </div>
            <div style={{ fontSize: 11.5, lineHeight: 1.55 }}>
              <div>1. Fuses feeds &amp; SOS clusters</div>
              <div>2. Updates Dynamic Risk Polygons</div>
              <div>3. Audits active route segments</div>
              <div className="font-mono" style={{ color: '#fda4af', marginTop: 4, fontSize: 10.5 }}>
                EMITS: ROUTE_INVALIDATED ({counts.ROUTE_INVALIDATED || 0})
              </div>
            </div>
          </div>

          <ArrowRight size={18} color="#64748b" />

          {/* Col 3: Swarm Orchestration */}
          <div className="card" style={{ borderColor: 'rgba(34, 211, 238, 0.45)', background: 'rgba(8, 51, 68, 0.25)' }}>
            <div className="badge badge-cyan" style={{ marginBottom: 6 }}>Pathfinder + Dispatcher</div>
            <div style={{ fontSize: 11.5, lineHeight: 1.55 }}>
              <div>• Subscribes to <code>ROUTE_INVALIDATED</code></div>
              <div>• Runs Multi-Modal A* Bypass</div>
              <div>• Schedules Truck &rarr; Drone/Rover Handoffs</div>
              <div className="font-mono" style={{ color: '#67e8f9', marginTop: 4, fontSize: 10.5 }}>
                EMITS: swarm.routing ({counts['swarm.routing'] || 0})
              </div>
            </div>
          </div>

          <ArrowRight size={18} color="#64748b" />

          {/* Col 4: Auditor & UI */}
          <div className="card" style={{ borderColor: 'rgba(16, 185, 129, 0.4)' }}>
            <div className="badge badge-emerald" style={{ marginBottom: 6 }}>Auditor + Command UI</div>
            <div style={{ fontSize: 11.5, lineHeight: 1.55 }}>
              <div>• Logs XAI Rationale &amp; Counterfactuals</div>
              <div>• Streams WebSocket UI Updates</div>
              <div>• Displays Live Chaos &amp; Map Layers</div>
            </div>
          </div>
        </div>
      </div>

      {/* 5 Recommended Stack Pillars */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(380px, 1fr))', gap: 14 }}>
        {STACK_PILLARS.map((p) => {
          const Icon = p.icon;
          return (
            <div key={p.title} className="card" style={{ padding: 15 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
                <Icon size={18} color={p.color} />
                <h3 style={{ margin: 0, fontSize: 14.5, fontWeight: 700 }}>{p.title}</h3>
              </div>

              <div style={{ marginBottom: 9 }}>
                <div style={{ fontSize: 10, fontWeight: 700, color: '#6ee7b7', marginBottom: 3, display: 'flex', alignItems: 'center', gap: 4 }}>
                  <CheckCircle2 size={11} /> IMPLEMENTED IN THIS APP
                </div>
                <div style={{ fontSize: 12, color: '#e2e8f0', lineHeight: 1.5 }}>{p.implemented}</div>
              </div>

              <div style={{ marginBottom: 10 }}>
                <div style={{ fontSize: 10, fontWeight: 700, color: '#67e8f9', marginBottom: 3 }}>
                  PRODUCTION SCALE RECOMMENDATION
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                  {p.recommended}
                </div>
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                {p.topics.map((t) => (
                  <span key={t} className="badge badge-slate font-mono" style={{ fontSize: 9.5 }}>
                    {t}
                  </span>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
