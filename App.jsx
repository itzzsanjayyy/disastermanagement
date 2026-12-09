import React, { useEffect, useRef, useState } from 'react';
import {
  ShieldAlert,
  CloudRain,
  Wind,
  Radio,
  Wifi,
  WifiOff,
  RefreshCw,
  Map as MapIcon,
  Network,
  AlertTriangle,
} from 'lucide-react';
import TacticalMap from './components/TacticalMap.jsx';
import ChaosSimulatorPanel from './components/ChaosSimulatorPanel.jsx';
import SwarmIntelPanel from './components/SwarmIntelPanel.jsx';
import ArchitectureView from './components/ArchitectureView.jsx';

export default function App() {
  const [view, setView] = useState('COMMAND'); // COMMAND | ARCHITECTURE
  const [wsConnected, setWsConnected] = useState(false);

  const [theater, setTheater] = useState({ nodes: [], edges: [], blockedEdges: [] });
  const [weather, setWeather] = useState(null);
  const [gpsHealth, setGpsHealth] = useState(null);
  const [chaosIntensity, setChaosIntensity] = useState(0.22);
  const [hazardLayer, setHazardLayer] = useState({ type: 'FeatureCollection', features: [] });
  const [vehicles, setVehicles] = useState([]);
  const [invalidatedTrails, setInvalidatedTrails] = useState([]);
  const [sosQueue, setSosQueue] = useState([]);
  const [handoffs, setHandoffs] = useState([]);
  const [decisions, setDecisions] = useState([]);
  const [events, setEvents] = useState([]);
  const [stats, setStats] = useState({});

  const [focusedVehicleId, setFocusedVehicleId] = useState(null);
  const [mapClickMode, setMapClickMode] = useState('INSPECT');
  const [latestBanner, setLatestBanner] = useState(null);
  const bannerTimerRef = useRef(null);

  function showBanner(kind, text) {
    setLatestBanner({ kind, text });
    if (bannerTimerRef.current) clearTimeout(bannerTimerRef.current);
    bannerTimerRef.current = setTimeout(() => setLatestBanner(null), 6500);
  }

  function applyStatePayload(data, includeTheater = false) {
    if (includeTheater && data.theater) {
      setTheater(data.theater);
    } else if (data.blockedEdges) {
      setTheater((prev) => ({ ...prev, blockedEdges: data.blockedEdges }));
    }
    if (data.weather) setWeather(data.weather);
    if (data.gpsHealth) setGpsHealth(data.gpsHealth);
    if (typeof data.chaosIntensity === 'number') setChaosIntensity(data.chaosIntensity);
    if (data.hazardLayer) setHazardLayer(data.hazardLayer);
    if (data.vehicles) setVehicles(data.vehicles);
    if (data.invalidatedTrails) setInvalidatedTrails(data.invalidatedTrails);
    if (data.sosQueue) setSosQueue(data.sosQueue);
    if (data.handoffs) setHandoffs(data.handoffs);
    if (data.decisions) setDecisions(data.decisions);
    if (data.events) setEvents(data.events);
    if (data.stats) setStats(data.stats);
  }

  // Bootstrap initial state & establish live WebSocket stream
  useEffect(() => {
    let ws = null;
    let reconnectTimer = null;
    let disposed = false;

    fetch('/api/state')
      .then((r) => r.json())
      .then((data) => {
        if (!disposed) applyStatePayload(data, true);
      })
      .catch(() => {});

    function connectWs() {
      if (disposed) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${protocol}//${window.location.host}/ws`;
      ws = new WebSocket(wsUrl);

      ws.onopen = () => {
        setWsConnected(true);
      };

      ws.onmessage = (msg) => {
        try {
          const parsed = JSON.parse(msg.data);
          if (parsed.type === 'INIT_STATE') {
            applyStatePayload(parsed.data, true);
          } else if (parsed.type === 'STATE_TICK') {
            applyStatePayload(parsed.data, false);
          } else if (parsed.type === 'SWARM_EVENT') {
            const evt = parsed.event;
            setEvents((prev) => [evt, ...prev].slice(0, 80));

            if (evt.topic === 'ROUTE_INVALIDATED') {
              const p = evt.payload;
              showBanner(
                'INVALIDATED',
                `ROUTE_INVALIDATED: ${p.callsign} (${p.mode}) blocked by ${p.hazardType} — Pathfinder rerouting!`
              );
            } else if (evt.topic === 'swarm.handoff' && evt.payload?.stage === 'APPROACHING_HUB') {
              const h = evt.payload;
              showBanner(
                'HANDOFF',
                `MULTI-MODAL HANDOFF ${h.id}: ${h.donorCallsign} -> ${h.hubName} -> ${h.receiverCallsign}`
              );
            }
          }
        } catch {
          // Ignore malformed frame
        }
      };

      ws.onclose = () => {
        setWsConnected(false);
        if (!disposed) {
          reconnectTimer = setTimeout(connectWs, 2000);
        }
      };
    }

    connectWs();

    return () => {
      disposed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (ws) ws.close();
    };
  }, []);

  async function handleIntensityChange(val) {
    setChaosIntensity(val);
    await fetch('/api/chaos/intensity', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ intensity: val }),
    });
  }

  async function handleTriggerChaos(type, lat = null, lng = null) {
    await fetch('/api/chaos/trigger', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type, lat, lng }),
    });
  }

  async function handleMapAction(mode, lat, lng) {
    await handleTriggerChaos(mode, lat, lng);
    setMapClickMode('INSPECT');
  }

  async function handleRefreshWeather() {
    const res = await fetch('/api/weather/refresh', { method: 'POST' });
    if (res.ok) {
      const w = await res.json();
      setWeather(w);
    }
  }

  const activeSosCount = sosQueue.filter((s) => s.status !== 'RESOLVED').length;

  return (
    <div className="app-shell">
      {/* Top Command Bar */}
      <header className="topbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div
            style={{
              width: 30,
              height: 30,
              borderRadius: 7,
              background: 'linear-gradient(135deg, rgba(34,211,238,0.25), rgba(244,63,94,0.25))',
              border: '1px solid rgba(34,211,238,0.5)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <ShieldAlert size={17} color="#22d3ee" />
          </div>
          <div>
            <div style={{ fontSize: 13.5, fontWeight: 700, letterSpacing: '0.04em' }}>
              AEGIS-SWARM{' '}
              <span style={{ color: 'var(--cyan)', fontWeight: 500, fontSize: 11.5 }}>
                // SENTINEL LOGISTICS COMMAND
              </span>
            </div>
            <div style={{ fontSize: 10, color: 'var(--text-secondary)' }}>
              Multi-Agent Emergency Response &bull; Dynamic Hazard Polygons &bull; Multi-Modal Handoffs
            </div>
          </div>
        </div>

        {/* Live External Feeds Strip */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'nowrap', whiteSpace: 'nowrap' }}>
          <div className="card" style={{ display: 'flex', alignItems: 'center', gap: 7, padding: '4px 9px', whiteSpace: 'nowrap' }}>
            <CloudRain size={13} color="#60a5fa" />
            <div className="font-mono" style={{ fontSize: 10.5, whiteSpace: 'nowrap' }}>
              <span style={{ color: '#e2e8f0', fontWeight: 600 }}>
                {weather?.condition || 'Loading...'}
              </span>{' '}
              <span style={{ color: '#94a3b8' }}>
                {weather ? `${weather.temperatureC}°C` : ''}
              </span>
              <span style={{ color: '#fcd34d', marginLeft: 6 }}>
                <Wind size={11} style={{ verticalAlign: 'middle' }} /> {weather?.effectiveWindSpeedKt ?? '--'} kt
              </span>
            </div>
            <span
              className={`badge ${weather?.status === 'LIVE_CONNECTED' ? 'badge-emerald' : 'badge-amber'}`}
              style={{ fontSize: 9 }}
            >
              {weather?.status === 'LIVE_CONNECTED' ? 'OPEN-METEO LIVE' : 'SIM FALLBACK'}
            </span>
            <button
              className="btn"
              style={{ padding: '2px 5px' }}
              onClick={handleRefreshWeather}
              title="Poll Live Open-Meteo Weather API"
            >
              <RefreshCw size={11} />
            </button>
          </div>

          <div className="card font-mono" style={{ display: 'flex', alignItems: 'center', gap: 7, padding: '4px 9px', fontSize: 10.5, whiteSpace: 'nowrap' }}>
            <Radio size={13} color={gpsHealth?.anomalies ? '#fb7185' : '#34d399'} />
            <span>GPS {gpsHealth?.avgSignalPct ?? 96}%</span>
            <span style={{ color: 'var(--text-muted)' }}>|</span>
            <span style={{ color: '#fda4af' }}>SOS {activeSosCount}</span>
            <span style={{ color: 'var(--text-muted)' }}>|</span>
            <span style={{ color: '#fb7185', display: 'flex', alignItems: 'center', gap: 3 }}>
              <AlertTriangle size={11} /> {stats?.routeInvalidations || 0} INV
            </span>
          </div>

          <span className={`badge ${wsConnected ? 'badge-emerald' : 'badge-rose'}`}>
            {wsConnected ? <Wifi size={11} /> : <WifiOff size={11} />}
            {wsConnected ? 'WS STREAM' : 'RECONNECTING'}
          </span>

          {/* View Switcher */}
          <div style={{ display: 'flex', gap: 4 }}>
            <button
              className={`btn ${view === 'COMMAND' ? 'btn-active' : ''}`}
              onClick={() => setView('COMMAND')}
            >
              <MapIcon size={13} /> Command Map
            </button>
            <button
              className={`btn ${view === 'ARCHITECTURE' ? 'btn-active' : ''}`}
              onClick={() => setView('ARCHITECTURE')}
            >
              <Network size={13} /> Architecture &amp; Stack
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      {view === 'COMMAND' ? (
        <main className="workspace-grid">
          <ChaosSimulatorPanel
            chaosIntensity={chaosIntensity}
            weather={weather}
            vehicles={vehicles}
            focusedVehicleId={focusedVehicleId}
            mapClickMode={mapClickMode}
            onIntensityChange={handleIntensityChange}
            onTriggerChaos={handleTriggerChaos}
            onSelectVehicle={setFocusedVehicleId}
            onChangeMapClickMode={setMapClickMode}
          />

          <section className="map-stage">
            <TacticalMap
              theater={theater}
              hazardLayer={hazardLayer}
              vehicles={vehicles}
              invalidatedTrails={invalidatedTrails}
              sosQueue={sosQueue}
              handoffs={handoffs}
              focusedVehicleId={focusedVehicleId}
              mapClickMode={mapClickMode}
              onMapAction={handleMapAction}
              latestBanner={latestBanner}
            />
          </section>

          <SwarmIntelPanel
            handoffs={handoffs}
            decisions={decisions}
            events={events}
            sosQueue={sosQueue}
            stats={stats}
            onSelectVehicle={setFocusedVehicleId}
          />
        </main>
      ) : (
        <ArchitectureView
          stats={stats}
          weather={weather}
          gpsHealth={gpsHealth}
          hazardLayer={hazardLayer}
        />
      )}
    </div>
  );
}
