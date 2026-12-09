import React from 'react';
import {
  Flame,
  Waves,
  AlertOctagon,
  CloudLightning,
  Radio,
  Users,
  RotateCcw,
  Truck,
  Plane,
  Navigation,
  Crosshair,
  BatteryCharging,
} from 'lucide-react';

const STATUS_BADGE = {
  IDLE: 'badge-slate',
  EN_ROUTE: 'badge-emerald',
  HANDOFF_APPROACH: 'badge-violet',
  TRANSFERRING: 'badge-amber',
  DELIVERING: 'badge-cyan',
};

export default function ChaosSimulatorPanel({
  chaosIntensity,
  weather,
  vehicles,
  focusedVehicleId,
  mapClickMode,
  onIntensityChange,
  onTriggerChaos,
  onSelectVehicle,
  onChangeMapClickMode,
}) {
  const pct = Math.round(chaosIntensity * 100);
  const scaleFactor = (0.85 + chaosIntensity * 0.95).toFixed(2);

  return (
    <aside className="sidebar-left">
      {/* Chaos Injection Simulator */}
      <div className="panel-section">
        <div className="section-header">
          <span>Chaos Injection Simulator</span>
          <span className={`badge ${pct >= 65 ? 'badge-rose' : pct >= 35 ? 'badge-amber' : 'badge-emerald'}`}>
            {pct >= 65 ? 'CRITICAL' : pct >= 35 ? 'ELEVATED' : 'NOMINAL'}
          </span>
        </div>

        {/* Live Disaster Slider */}
        <div className="card" style={{ marginBottom: 10 }}>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: 6,
              fontSize: 11,
            }}
          >
            <span style={{ color: 'var(--text-secondary)', fontWeight: 600 }}>
              Live Disaster Intensity
            </span>
            <span className="font-mono" style={{ fontWeight: 700, color: pct > 60 ? '#fda4af' : '#67e8f9' }}>
              {pct}%
            </span>
          </div>

          <input
            type="range"
            min={0}
            max={100}
            value={pct}
            onChange={(e) => onIntensityChange(Number(e.target.value) / 100)}
            className="chaos-slider"
            aria-label="Live Disaster Intensity Slider"
          />

          <div
            className="font-mono"
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: 6,
              marginTop: 8,
              fontSize: 10,
              color: 'var(--text-secondary)',
            }}
          >
            <div>
              Polygon Scale: <span style={{ color: '#f8fafc' }}>{scaleFactor}x</span>
            </div>
            <div>
              Wind Gusts: <span style={{ color: '#fcd34d' }}>{weather?.effectiveWindGustsKt ?? '--'} kt</span>
            </div>
          </div>
        </div>

        {/* One-Click Chaos Trigger Buttons */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, marginBottom: 10 }}>
          <button className="btn btn-chaos" onClick={() => onTriggerChaos('FLASH_FLOOD')}>
            <Waves size={13} color="#60a5fa" /> Flash Flood
          </button>
          <button className="btn btn-chaos" onClick={() => onTriggerChaos('BRIDGE_COLLAPSE')}>
            <AlertOctagon size={13} color="#fb7185" /> Bridge Collapse
          </button>
          <button className="btn btn-chaos" onClick={() => onTriggerChaos('WILDFIRE_SMOKE')}>
            <Flame size={13} color="#fb923c" /> Toxic Plume
          </button>
          <button className="btn btn-chaos" onClick={() => onTriggerChaos('SEVERE_STORM')}>
            <CloudLightning size={13} color="#c084fc" /> Microburst
          </button>
          <button className="btn btn-chaos" onClick={() => onTriggerChaos('GPS_BLACKOUT')}>
            <Radio size={13} color="#f472b6" /> GNSS Blackout
          </button>
          <button className="btn btn-chaos" onClick={() => onTriggerChaos('MASS_SOS_SURGE')}>
            <Users size={13} color="#fda4af" /> Mass SOS (+4)
          </button>
        </div>

        <button
          className="btn"
          style={{ width: '100%', justifyContent: 'center', marginBottom: 10 }}
          onClick={() => onTriggerChaos('RESET')}
        >
          <RotateCcw size={12} /> Reset Theater to Live Baseline
        </button>

        {/* Map Click Drop Mode */}
        <div style={{ fontSize: 10, color: 'var(--text-secondary)', marginBottom: 5, fontWeight: 600 }}>
          MAP CLICK INJECTION MODE
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 5 }}>
          {[
            { id: 'INSPECT', label: 'Inspect' },
            { id: 'CUSTOM_SOS', label: '+ Drop SOS' },
            { id: 'FLASH_FLOOD', label: '+ Drop Flood' },
            { id: 'WILDFIRE_SMOKE', label: '+ Drop Plume' },
          ].map((m) => (
            <button
              key={m.id}
              className={`btn ${mapClickMode === m.id ? 'btn-active' : ''}`}
              style={{ fontSize: 10, padding: '5px 6px' }}
              onClick={() => onChangeMapClickMode(m.id)}
            >
              <Crosshair size={11} /> {m.label}
            </button>
          ))}
        </div>
      </div>

      {/* Autonomous Fleet Telemetry */}
      <div className="panel-section" style={{ flex: 1 }}>
        <div className="section-header">
          <span>Autonomous Fleet ({vehicles.length})</span>
          <span className="font-mono" style={{ fontSize: 10, color: 'var(--text-secondary)' }}>
            1.6Hz GPS
          </span>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
          {vehicles.map((v) => {
            const Icon = v.mode === 'drone' ? Plane : v.mode === 'rover' ? Navigation : Truck;
            const iconColor =
              v.mode === 'drone' ? '#22d3ee' : v.mode === 'rover' ? '#10b981' : '#f59e0b';
            const isFocused = focusedVehicleId === v.id;

            return (
              <div
                key={v.id}
                className="card card-interactive"
                style={{
                  borderColor: isFocused ? '#22d3ee' : undefined,
                  background: isFocused ? 'rgba(14, 116, 144, 0.22)' : undefined,
                }}
                onClick={() => onSelectVehicle(isFocused ? null : v.id)}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Icon size={14} color={iconColor} />
                    <span className="font-mono" style={{ fontSize: 11, fontWeight: 700 }}>
                      {v.callsign}
                    </span>
                    <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>({v.mode})</span>
                  </div>
                  <span className={`badge ${STATUS_BADGE[v.status] || 'badge-slate'}`}>
                    {v.status.replace('_', ' ')}
                  </span>
                </div>

                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    marginTop: 5,
                    fontSize: 10,
                    color: 'var(--text-secondary)',
                  }}
                >
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 165 }}>
                    {v.cargo ? `📦 ${v.cargo}` : 'Standby at staging hub'}
                  </span>
                  <span className="font-mono" style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                    <BatteryCharging size={11} color="#6ee7b7" />
                    {v.batteryOrFuelPct}%
                  </span>
                </div>

                {v.activeRoute && (
                  <div
                    className="font-mono"
                    style={{
                      marginTop: 4,
                      fontSize: 9.5,
                      color: '#94a3b8',
                      display: 'flex',
                      justifyContent: 'space-between',
                    }}
                  >
                    <span>&rarr; {v.activeRoute.targetNodeId}</span>
                    <span>
                      {v.actualSpeedKmh} km/h | ETA {v.activeRoute.etaMinutes}m
                    </span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </aside>
  );
}
