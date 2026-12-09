import { EventEmitter } from 'events';

/**
 * Typed Multi-Agent Swarm Pub/Sub Event Bus.
 * Connects Sentinel, Pathfinder, Dispatcher, and Auditor agents
 * while streaming real-time events to connected Command UI clients.
 */
export const TOPICS = {
  TELEMETRY_WEATHER: 'telemetry.weather',
  TELEMETRY_SOS: 'telemetry.sos',
  TELEMETRY_GPS: 'telemetry.gps',
  HAZARD_LAYER: 'sentinel.hazard_layer',
  ROUTE_INVALIDATED: 'ROUTE_INVALIDATED',
  SWARM_ROUTING: 'swarm.routing',
  SWARM_HANDOFF: 'swarm.handoff',
  SWARM_DECISIONS: 'swarm.decisions',
  CHAOS_INJECTED: 'chaos.injected',
};

export class SwarmBus extends EventEmitter {
  constructor(maxHistory = 160) {
    super();
    this.setMaxListeners(50);
    this.maxHistory = maxHistory;
    this.history = [];
    this.seq = 0;
    this.topicCounts = Object.fromEntries(Object.values(TOPICS).map((t) => [t, 0]));
  }

  publish(topic, payload, meta = {}) {
    const event = {
      id: `EVT-${++this.seq}`,
      topic,
      timestamp: new Date().toISOString(),
      epochMs: Date.now(),
      agent: meta.agent || 'SYSTEM',
      severity: meta.severity || 'INFO',
      payload,
    };

    this.topicCounts[topic] = (this.topicCounts[topic] || 0) + 1;

    // Keep lightweight high-level logs in history (skip raw 1Hz GPS frames to preserve signal-to-noise)
    if (topic !== TOPICS.TELEMETRY_GPS && topic !== TOPICS.HAZARD_LAYER) {
      this.history.unshift(event);
      if (this.history.length > this.maxHistory) {
        this.history.length = this.maxHistory;
      }
    }

    this.emit(topic, event);
    this.emit('*', event);
    return event;
  }

  subscribe(topic, handler) {
    this.on(topic, handler);
    return () => this.off(topic, handler);
  }

  getRecentEvents(limit = 60, topicFilter = null) {
    const list = topicFilter
      ? this.history.filter((e) => e.topic === topicFilter)
      : this.history;
    return list.slice(0, limit);
  }
}
