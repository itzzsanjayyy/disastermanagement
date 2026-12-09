import { TOPICS } from '../bus.js';
import { findOptimalRoute, haversineKm } from '../spatial.js';

/**
 * Spatial Routing & Re-Pathing Agent (PathfinderAgent)
 *
 * Role:
 *  - Evaluates dynamic A* routes across ground, amphibious, and aerial layers.
 *  - Computes candidate alternatives (Direct vs. Detour vs. Multi-Modal Handoff).
 *  - Emits explainable decision traces (XAI) for every route calculation or invalidation recovery.
 */
export class PathfinderAgent {
  constructor({ bus, graph, sentinel }) {
    this.bus = bus;
    this.graph = graph;
    this.sentinel = sentinel;
    this.routeSeq = 100;
  }

  nearestNodeId(lat, lng, allowedModes = null) {
    let bestId = this.graph.nodes[0].id;
    let bestDist = Infinity;

    for (const node of this.graph.nodes) {
      if (allowedModes) {
        const edges = this.graph.adjacency.get(node.id) || [];
        const hasMode = edges.some((e) => e.modes.some((m) => allowedModes.includes(m)));
        if (!hasMode) continue;
      }
      const d = haversineKm({ lat, lng }, node);
      if (d < bestDist) {
        bestDist = d;
        bestId = node.id;
      }
    }
    return bestId;
  }

  /**
   * Computes a safe route for a specific vehicle, starting from its current coordinates
   * snapped to its nearest reachable graph node.
   */
  computeVehicleRoute(vehicle, targetNodeId, reason = 'Mission dispatch') {
    const startNodeId =
      vehicle.currentNodeId || this.nearestNodeId(vehicle.lat, vehicle.lng, [vehicle.mode]);

    const route = findOptimalRoute({
      nodesById: this.graph.nodesById,
      adjacency: this.graph.adjacency,
      startNodeId,
      endNodeId: targetNodeId,
      mode: vehicle.mode,
      speedKmh: vehicle.speedKmh,
      hazardCollection: this.sentinel.hazardCollection,
      blockedEdges: this.sentinel.blockedEdges,
    });

    if (!route) return null;

    // Prepend exact current vehicle coordinates if it is mid-segment
    const firstNode = this.graph.nodesById[startNodeId];
    if (haversineKm(vehicle, firstNode) > 0.08) {
      route.coords.unshift({ lat: vehicle.lat, lng: vehicle.lng, nodeId: null });
    }

    const routeObj = {
      id: `RT-${++this.routeSeq}`,
      vehicleId: vehicle.id,
      mode: vehicle.mode,
      startNodeId,
      targetNodeId,
      reason,
      createdAt: new Date().toISOString(),
      ...route,
    };

    return routeObj;
  }

  /**
   * Evaluates whether a single-mode route or a Multi-Modal Handoff (Donor -> Hub -> Receiver)
   * gives the safest & fastest delivery to targetNodeId.
   */
  planSupplyChainOption({
    donorVehicle,
    receiverVehicles,
    targetNodeId,
    triggerContext = 'NEW_MISSION',
  }) {
    const directRoute = this.computeVehicleRoute(donorVehicle, targetNodeId, triggerContext);
    const handoffHubs = this.graph.nodes.filter((n) => n.type === 'handoff');
    const candidates = [];

    if (directRoute) {
      const score = directRoute.etaMinutes + directRoute.riskScore * 0.45;
      candidates.push({
        strategy: 'DIRECT_SINGLE_MODE',
        label: `Direct ${donorVehicle.mode.toUpperCase()} (${donorVehicle.callsign})`,
        donorRoute: directRoute,
        receiverRoute: null,
        hubId: null,
        receiver: null,
        totalEtaMin: directRoute.etaMinutes,
        totalRisk: directRoute.riskScore,
        score,
        feasible: true,
      });
    } else {
      candidates.push({
        strategy: 'DIRECT_SINGLE_MODE',
        label: `Direct ${donorVehicle.mode.toUpperCase()} (${donorVehicle.callsign})`,
        totalEtaMin: Infinity,
        totalRisk: 100,
        score: Infinity,
        feasible: false,
        blockReason: `All ${donorVehicle.mode} corridors severed or blocked by active hazard polygons`,
      });
    }

    // Evaluate Multi-Modal Handoff through every hub if donor is ground truck/rover and receiver is drone/rover
    for (const receiver of receiverVehicles) {
      if (receiver.id === donorVehicle.id) continue;
      if (receiver.mode === donorVehicle.mode) continue;

      for (const hub of handoffHubs) {
        const leg1 = this.computeVehicleRoute(donorVehicle, hub.id, 'Handoff Leg 1');
        if (!leg1) continue;

        const receiverToHub = this.computeVehicleRoute(receiver, hub.id, 'Receiver Intercept');
        if (!receiverToHub) continue;

        const leg2 = findOptimalRoute({
          nodesById: this.graph.nodesById,
          adjacency: this.graph.adjacency,
          startNodeId: hub.id,
          endNodeId: targetNodeId,
          mode: receiver.mode,
          speedKmh: receiver.speedKmh,
          hazardCollection: this.sentinel.hazardCollection,
          blockedEdges: this.sentinel.blockedEdges,
        });
        if (!leg2) continue;

        const syncWaitMin = Math.max(leg1.etaMinutes, receiverToHub.etaMinutes);
        const handoffOverheadMin = 1.2; // Autonomous cargo latch transfer time
        const totalEtaMin = Number((syncWaitMin + handoffOverheadMin + leg2.etaMinutes).toFixed(1));
        const totalRisk = Number(((leg1.riskScore + leg2.riskScore) * 0.5).toFixed(1));
        const score = totalEtaMin + totalRisk * 0.4;

        candidates.push({
          strategy: 'MULTI_MODAL_HANDOFF',
          label: `${donorVehicle.callsign} (${donorVehicle.mode}) -> ${hub.name} -> ${receiver.callsign} (${receiver.mode})`,
          donorRoute: leg1,
          receiverInterceptRoute: receiverToHub,
          receiverDeliveryRoute: {
            id: `RT-${++this.routeSeq}`,
            vehicleId: receiver.id,
            mode: receiver.mode,
            startNodeId: hub.id,
            targetNodeId,
            reason: 'Multi-modal last-mile relay',
            createdAt: new Date().toISOString(),
            ...leg2,
          },
          hubId: hub.id,
          hubName: hub.name,
          receiver,
          totalEtaMin,
          totalRisk,
          score,
          feasible: true,
        });
      }
    }

    const feasible = candidates.filter((c) => c.feasible).sort((a, b) => a.score - b.score);
    const winner = feasible[0] || null;

    return {
      winner,
      candidates: candidates.slice(0, 5),
    };
  }

  publishRoutingUpdate(vehicle, route, triggerReason) {
    this.bus.publish(
      TOPICS.SWARM_ROUTING,
      {
        vehicleId: vehicle.id,
        callsign: vehicle.callsign,
        mode: vehicle.mode,
        routeId: route.id,
        targetNodeId: route.targetNodeId,
        distanceKm: route.distanceKm,
        etaMinutes: route.etaMinutes,
        riskScore: route.riskScore,
        nodeCount: route.nodeIds.length,
        triggerReason,
      },
      { agent: 'PathfinderAgent', severity: 'INFO' }
    );
  }
}
