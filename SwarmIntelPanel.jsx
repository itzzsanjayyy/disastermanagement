import React, { useState } from 'react';
import {
  ArrowRightLeft,
  BrainCircuit,
  Activity,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Siren,
} from 'lucide-react';

const TOPIC_COLORS = {
  ROUTE_INVALIDATED: 'badge-rose',
  'swarm.routing': 'badge-cyan',
  'swarm.handoff': 'badge-violet',
  'swarm.decisions': 'badge-emerald',
  'telemetry.sos': 'badge-amber',
  'telemetry.weather': 'badge-slate',
  'chaos.injected': 'badge-rose',
};

export default function SwarmIntelPanel({
  handoffs,
  decisions,
  events,
  sosQueue,
  stats,
  onSelectVehicle,
}) {
  const [activeTab, setActiveTab] = useState('XAI'); // XAI | HANDOFFS | BUS | SOS
  const [topicFilter, setTopicFilter] = useState('ALL');
  const [expandedXaiId, setExpandedXaiId] = useState(null);

  const filteredEvents =
    topicFilter === 'ALL' ? events : events.filter((e) => e.topic === topicFilter);

  const activeHandoffsCount = handoffs.filter((h) => h.stage !== 'COMPLETED').length;
  const activeSosCount = sosQueue.filter((s) => s.status !== 'RESOLVED').length;

  return (
    <aside className="sidebar-right">
      {/* Sub-navigation tabs */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(4, 1fr)',
          gap: 4,
          padding: 8,
          borderBottom: '1px solid var(--border-subtle)',
          background: 'rgba(6, 11, 23, 0.96)',
        }}
      >
        <button
          className={`btn ${activeTab === 'XAI' ? 'btn-active' : ''}`}
          style={{ padding: '6px 4px', fontSize: 10 }}
          onClick={() => setActiveTab('XAI')}
        >
          <BrainCircuit size={12} /> XAI ({decisions.length})
        </button>
        <button
          className={`btn ${activeTab === 'HANDOFFS' ? 'btn-active' : ''}`}
          style={{ padding: '6px 4px', fontSize: 10 }}
          onClick={() => setActiveTab('HANDOFFS')}
        >
          <ArrowRightLeft size={12} /> Handoffs ({activeHandoffsCount})
        </button>
        <button
          className={`btn ${activeTab === 'BUS' ? 'btn-active' : ''}`}
          style={{ padding: '6px 4px', fontSize: 10 }}
          onClick={() => setActiveTab('BUS')}
        >
          <Activity size={12} /> Bus ({stats?.routeInvalidations || 0})
        </button>
        <button
          className={`btn ${activeTab === 'SOS' ? 'btn-active' : ''}`}
          style={{ padding: '6px 4px', fontSize: 10 }}
          onClick={() => setActiveTab('SOS')}
        >
          <Siren size={12} /> SOS ({activeSosCount})
        </button>
      </div>

      {/* TAB 1: Explainable Swarm Decisions (XAI) + Active Handoff Summary */}
      {activeTab === 'XAI' && (
        <div className="panel-section" style={{ flex: 1 }}>
          {/* Quick Multi-Modal Handoff Banner if one is live */}
          {handoffs.length > 0 && (
            <div style={{ marginBottom: 12 }}>
              <div className="section-header" style={{ marginBottom: 6 }}>
                <span>Active Multi-Modal Relay</span>
                <span className="badge badge-violet">{handoffs[0].stage.replace('_', ' ')}</span>
              </div>
              <HandoffCard handoff={handoffs[0]} compact />
            </div>
          )}

          <div className="section-header">
            <span>Explainable Swarm Decisions (XAI)</span>
            <span className="font-mono" style={{ fontSize: 10, color: 'var(--text-secondary)' }}>
              Auditor Ledger
            </span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {decisions.map((d, idx) => {
              const isOpen = expandedXaiId ? expandedXaiId === d.id : idx === 0;
              return (
                <div
                  key={d.id}
                  className="card card-interactive"
                  onClick={() => setExpandedXaiId(isOpen ? 'NONE' : d.id)}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                      <span className="badge badge-cyan">{d.agent.replace('Agent', '')}</span>
                      <span className="font-mono" style={{ fontSize: 9.5, color: 'var(--text-muted)' }}>
                        {d.id}
                      </span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                      <span className="font-mono" style={{ fontSize: 10, color: '#6ee7b7' }}>
                        {Math.round((d.confidence || 0.92) * 100)}% conf
                      </span>
                      {isOpen ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                    </div>
                  </div>

                  <div style={{ fontSize: 12, fontWeight: 600, marginTop: 5, color: '#f8fafc' }}>
                    {d.title}
                  </div>

                  <div style={{ fontSize: 10.5, color: '#fda4af', marginTop: 3 }}>
                    Trigger: {d.trigger}
                  </div>

                  {isOpen && (
                    <div
                      style={{
                        marginTop: 8,
                        paddingTop: 8,
                        borderTop: '1px solid rgba(148,163,184,0.12)',
                        fontSize: 11,
                        lineHeight: 1.5,
                      }}
                    >
                      <div style={{ color: '#cbd5e1', marginBottom: 6 }}>{d.rationale}</div>
                      <div
                        className="font-mono"
                        style={{
                          fontSize: 10,
                          padding: '5px 7px',
                          borderRadius: 5,
                          background: 'rgba(16, 185, 129, 0.1)',
                          border: '1px solid rgba(16, 185, 129, 0.25)',
                          color: '#6ee7b7',
                        }}
                      >
                        SELECTED: {d.selectedAction}
                      </div>

                      {d.alternatives?.length > 0 && (
                        <div style={{ marginTop: 7 }}>
                          <div style={{ fontSize: 10, color: 'var(--text-muted)', marginBottom: 4 }}>
                            COUNTERFACTUALS / ALTERNATIVES EVALUATED:
                          </div>
                          {d.alternatives.map((alt, i) => (
                            <div
                              key={i}
                              className="font-mono"
                              style={{
                                fontSize: 9.5,
                                color: alt.feasible ? '#94a3b8' : '#fda4af',
                                display: 'flex',
                                justifyContent: 'space-between',
                                gap: 6,
                                padding: '2px 0',
                              }}
                            >
                              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                {alt.feasible ? '○' : '✕'} {alt.label}
                              </span>
                              <span>
                                {alt.feasible ? `${alt.etaMin}m` : 'BLOCKED'}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}

                      {d.relatedVehicleId && (
                        <button
                          className="btn"
                          style={{ marginTop: 7, fontSize: 10, padding: '3px 7px' }}
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectVehicle(d.relatedVehicleId);
                          }}
                        >
                          Focus {d.relatedVehicleId} on Map
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 2: Multi-Modal Handoffs */}
      {activeTab === 'HANDOFFS' && (
        <div className="panel-section" style={{ flex: 1 }}>
          <div className="section-header">
            <span>Multi-Modal Handoff Pipeline</span>
            <span className="font-mono" style={{ fontSize: 10, color: '#ddd6fe' }}>
              Done: {stats?.handoffsCompleted || 0}
            </span>
          </div>

          {handoffs.length === 0 ? (
            <div className="card" style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
              No handoffs triggered yet. Inject a Bridge Collapse or Flash Flood to force autonomous Truck &rarr; Drone / Rover relays!
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
              {handoffs.map((ho) => (
                <HandoffCard key={ho.id} handoff={ho} />
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: Live Swarm Event Bus */}
      {activeTab === 'BUS' && (
        <div className="panel-section" style={{ flex: 1 }}>
          <div className="section-header">
            <span>Swarm Event Bus Stream</span>
            <span className="badge badge-rose">
              {stats?.routeInvalidations || 0} INVALIDATED
            </span>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginBottom: 10 }}>
            {[
              { id: 'ALL', label: 'All' },
              { id: 'ROUTE_INVALIDATED', label: 'ROUTE_INVALIDATED' },
              { id: 'swarm.routing', label: 'Routing' },
              { id: 'swarm.handoff', label: 'Handoffs' },
              { id: 'telemetry.sos', label: 'SOS' },
              { id: 'chaos.injected', label: 'Chaos' },
            ].map((f) => (
              <button
                key={f.id}
                className={`btn ${topicFilter === f.id ? 'btn-active' : ''}`}
                style={{ fontSize: 9.5, padding: '3px 6px' }}
                onClick={() => setTopicFilter(f.id)}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {filteredEvents.map((evt) => (
              <div key={evt.id} className="card" style={{ padding: '7px 8px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span className={`badge ${TOPIC_COLORS[evt.topic] || 'badge-slate'}`}>
                    {evt.topic}
                  </span>
                  <span className="font-mono" style={{ fontSize: 9.5, color: 'var(--text-muted)' }}>
                    {new Date(evt.timestamp).toLocaleTimeString()}
                  </span>
                </div>
                <div style={{ fontSize: 11, marginTop: 4, color: '#e2e8f0' }}>
                  {formatEventMessage(evt)}
                </div>
                <div className="font-mono" style={{ fontSize: 9.5, color: 'var(--text-muted)', marginTop: 2 }}>
                  Publisher: {evt.agent} ({evt.id})
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 4: Crowdsourced SOS Triage */}
      {activeTab === 'SOS' && (
        <div className="panel-section" style={{ flex: 1 }}>
          <div className="section-header">
            <span>Crowdsourced SOS Reports</span>
            <span className="badge badge-emerald">Resolved: {stats?.sosResolved || 0}</span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
            {sosQueue.map((sos) => (
              <div key={sos.id} className="card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span className={`badge ${sos.status === 'RESOLVED' ? 'badge-emerald' : sos.priority === 'P1' ? 'badge-rose' : 'badge-amber'}`}>
                      {sos.priority}
                    </span>
                    <span className="font-mono" style={{ fontSize: 11, fontWeight: 700 }}>
                      {sos.id}
                    </span>
                  </div>
                  <span className={`badge ${sos.status === 'RESOLVED' ? 'badge-emerald' : 'badge-cyan'}`}>
                    {sos.status}
                  </span>
                </div>
                <div style={{ fontSize: 11.5, fontWeight: 600, marginTop: 4 }}>
                  {sos.locationName} ({sos.civilians} civilians)
                </div>
                <div style={{ fontSize: 10.5, color: 'var(--text-secondary)', marginTop: 2 }}>
                  Cargo: {sos.cargo}
                </div>
                {sos.assignedVehicles?.length > 0 && (
                  <div className="font-mono" style={{ fontSize: 10, color: '#67e8f9', marginTop: 4 }}>
                    Swarm Units: {sos.assignedVehicles.join(' -> ')}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </aside>
  );
}

function HandoffCard({ handoff, compact = false }) {
  const stageIdx =
    handoff.stage === 'APPROACHING_HUB'
      ? 1
      : handoff.stage === 'TRANSFERRING'
      ? 2
      : handoff.stage === 'LAST_MILE_DELIVERY'
      ? 3
      : 4;

  return (
    <div
      className="card"
      style={{
        borderColor: handoff.stage === 'COMPLETED' ? 'rgba(16,185,129,0.35)' : 'rgba(167,139,250,0.35)',
        background: 'rgba(24, 18, 46, 0.55)',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span className="font-mono" style={{ fontSize: 11, fontWeight: 700, color: '#ddd6fe' }}>
          {handoff.id} &bull; {handoff.sosId}
        </span>
        <span className={`badge ${handoff.stage === 'COMPLETED' ? 'badge-emerald' : 'badge-violet'}`}>
          {handoff.stage.replace('_', ' ')}
        </span>
      </div>

      <div
        className="font-mono"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 4,
          marginTop: 7,
          fontSize: 10.5,
          padding: '5px 7px',
          borderRadius: 5,
          background: 'rgba(15, 23, 42, 0.8)',
        }}
      >
        <span style={{ color: '#fcd34d' }}>
          {handoff.donorCallsign} ({handoff.donorMode})
        </span>
        <span style={{ color: '#a78bfa' }}>&rarr; {handoff.hubName.split(' ')[0]} &rarr;</span>
        <span style={{ color: '#67e8f9' }}>
          {handoff.receiverCallsign} ({handoff.receiverMode})
        </span>
      </div>

      {/* 3-Stage Stepper */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 4, marginTop: 7 }}>
        {['1. Rendezvous', '2. Cargo Transfer', '3. Last-Mile'].map((lbl, i) => {
          const active = stageIdx >= i + 1;
          return (
            <div
              key={lbl}
              style={{
                fontSize: 9.5,
                textAlign: 'center',
                padding: '3px 4px',
                borderRadius: 4,
                background: active ? 'rgba(167, 139, 250, 0.25)' : 'rgba(30, 41, 59, 0.5)',
                color: active ? '#f5f3ff' : '#64748b',
                border: active ? '1px solid rgba(167,139,250,0.45)' : '1px solid transparent',
              }}
            >
              {lbl}
            </div>
          );
        })}
      </div>

      {handoff.stage === 'TRANSFERRING' && (
        <div style={{ marginTop: 6 }}>
          <div style={{ height: 4, borderRadius: 4, background: '#1e293b', overflow: 'hidden' }}>
            <div
              style={{
                width: `${handoff.transferProgress}%`,
                height: '100%',
                background: 'linear-gradient(90deg, #a78bfa, #22d3ee)',
                transition: 'width 0.3s ease',
              }}
            />
          </div>
        </div>
      )}

      {!compact && (
        <div style={{ fontSize: 10, color: 'var(--text-secondary)', marginTop: 6, display: 'flex', justifyContent: 'space-between' }}>
          <span>Cargo: {handoff.cargo}</span>
          <span className="font-mono">Target: {handoff.targetName}</span>
        </div>
      )}
    </div>
  );
}

function formatEventMessage(evt) {
  const p = evt.payload || {};
  if (evt.topic === 'ROUTE_INVALIDATED') {
    return `${p.callsign} (${p.mode}) route ${p.routeId} INVALIDATED by ${p.hazardType} — ${p.reason}`;
  }
  if (evt.topic === 'swarm.routing') {
    return `${p.callsign} assigned ${p.routeId} -> ${p.targetNodeId} (${p.distanceKm} km, ETA ${p.etaMinutes}m) [${p.triggerReason}]`;
  }
  if (evt.topic === 'swarm.handoff') {
    return `${p.id}: ${p.donorCallsign} -> ${p.hubName} -> ${p.receiverCallsign} [${p.stage}]`;
  }
  if (evt.topic === 'telemetry.sos') {
    return `${p.id} (${p.priority}) at ${p.locationName}: ${p.civilians} civilians, ${p.cargo} [${p.status}]`;
  }
  if (evt.topic === 'telemetry.weather') {
    return `${p.condition} | Wind ${p.effectiveWindSpeedKt} kt (gusts ${p.effectiveWindGustsKt} kt) | Precip ${p.effectivePrecipitationMm} mm`;
  }
  if (evt.topic === 'chaos.injected') {
    return p.summary;
  }
  if (evt.topic === 'swarm.decisions') {
    return `${p.id}: ${p.title}`;
  }
  return JSON.stringify(p).slice(0, 120);
}
