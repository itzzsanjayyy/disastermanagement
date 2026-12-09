import { TOPICS } from '../bus.js';

/**
 * Explainability & Resilience Auditor Agent (AuditorAgent)
 *
 * Role:
 *  - Collects structured Explainable AI (XAI) decision cards from Sentinel, Pathfinder, and Dispatcher.
 *  - Tracks fleet resilience, invalidation recovery latency, and multi-modal handoff metrics.
 */
export class AuditorAgent {
  constructor({ bus }) {
    this.bus = bus;
    this.decisions = [];
    this.seq = 500;
    this.stats = {
      routeInvalidations: 0,
      reroutesCompleted: 0,
      handoffsScheduled: 0,
      handoffsCompleted: 0,
      sosResolved: 0,
    };

    this.bus.subscribe(TOPICS.ROUTE_INVALIDATED, () => {
      this.stats.routeInvalidations += 1;
    });
    this.bus.subscribe(TOPICS.SWARM_ROUTING, () => {
      this.stats.reroutesCompleted += 1;
    });
  }

  recordDecision({
    agent,
    title,
    trigger,
    rationale,
    selectedAction,
    alternatives = [],
    confidence = 0.94,
    impact = {},
    relatedVehicleId = null,
    relatedHandoffId = null,
  }) {
    const decision = {
      id: `XAI-${++this.seq}`,
      timestamp: new Date().toISOString(),
      agent,
      title,
      trigger,
      rationale,
      selectedAction,
      alternatives: alternatives.map((alt) => ({
        label: alt.label,
        feasible: alt.feasible,
        etaMin: Number.isFinite(alt.totalEtaMin) ? alt.totalEtaMin : null,
        riskScore: alt.totalRisk ?? null,
        reason: alt.blockReason || (alt.feasible ? 'Higher composite cost' : 'Blocked'),
      })),
      confidence,
      impact,
      relatedVehicleId,
      relatedHandoffId,
    };

    this.decisions.unshift(decision);
    if (this.decisions.length > 40) this.decisions.length = 40;

    this.bus.publish(TOPICS.SWARM_DECISIONS, decision, {
      agent,
      severity: 'INFO',
    });

    return decision;
  }

  getDecisions(limit = 20) {
    return this.decisions.slice(0, limit);
  }
}
