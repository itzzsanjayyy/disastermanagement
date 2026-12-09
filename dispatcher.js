import { INITIAL_FLEET } from '../network.js';
import { TOPICS } from '../bus.js';
import { haversineKm, interpolateCoord } from '../spatial.js';

const CARGO_TYPES = [
  'Trauma & Blood Plasma Kit',
  'Insulin & Cold-Chain Meds',
  'Water Purification & Rations',
  'Mesh Comms Repeater & Batteries',
  'AED & Respiratory Triage Pack',
];

/**
 * Fleet Orchestrator & Multi-Modal Handoff Agent (DispatcherAgent)
 */
export class DispatcherAgent {
  constructor({ bus, graph, sentinel, pathfinder, auditor }) {
    this.bus = bus;
    this.graph = graph;
    this.sentinel = sentinel;
    this.pathfinder = pathfinder;
    this.auditor = auditor;

    this.vehicles = INITIAL_FLEET.map((v) => {
      const node = graph.nodesById[v.homeNodeId];
      return {
        ...v,
        lat: node.lat,
        lng: node.lng,
        headingDeg: 0,
        actualSpeedKmh: 0,
        status: 'IDLE', // IDLE | EN_ROUTE | HANDOFF_APPROACH | TRANSFERRING | DELIVERING
        activeRoute: null,
        waypointIndex: 1,
        missionId: null,
        cargo: null,
        handoffId: null,
      };
    });

    this.sosQueue = [];
    this.handoffs = [];
    this.invalidatedTrails = []; // Short-lived visual flashes of invalidated routes
    this.sosSeq = 100;
    this.handoffSeq = 20;
    this.lastTickMs = Date.now();
    this.lastAutoSosMs = Date.now();

    // Subscribe to Sentinel's ROUTE_INVALIDATED events
    this.bus.subscribe(TOPICS.ROUTE_INVALIDATED, (evt) => {
      this.handleRouteInvalidated(evt.payload);
    });
  }

  seedInitialTheater() {
    // Seed 3 active SOS missions demonstrating immediate swarm dispatch + multi-modal handoff
    this.createSosMission({
      nodeId: 'ZONE-MARINA',
      priority: 'P1',
      civilians: 14,
      cargo: 'Trauma & Blood Plasma Kit',
      hazardHint: 'FLASH_FLOOD',
      forceMultiModal: true,
    });
    this.createSosMission({
      nodeId: 'ZONE-SAUSALITO',
      priority: 'P1',
      civilians: 9,
      cargo: 'Insulin & Cold-Chain Meds',
      hazardHint: 'SEVERE_STORM',
    });
    this.createSosMission({
      nodeId: 'MED-ALTA',
      priority: 'P2',
      civilians: 22,
      cargo: 'Mesh Comms Repeater & Batteries',
      hazardHint: 'WILDFIRE_SMOKE',
    });
  }

  createSosMission({
    nodeId = null,
    lat = null,
    lng = null,
    priority = 'P1',
    civilians = Math.floor(3 + Math.random() * 18),
    cargo = CARGO_TYPES[Math.floor(Math.random() * CARGO_TYPES.length)],
    hazardHint = 'FLASH_FLOOD',
    forceMultiModal = false,
  } = {}) {
    let targetNodeId = nodeId;
    if (!targetNodeId && lat != null && lng != null) {
      targetNodeId = this.pathfinder.nearestNodeId(lat, lng);
    }
    if (!targetNodeId) {
      const candidateNodes = this.graph.nodes.filter(
        (n) => n.type === 'zone' || n.type === 'hospital'
      );
      targetNodeId = candidateNodes[Math.floor(Math.random() * candidateNodes.length)].id;
    }

    const targetNode = this.graph.nodesById[targetNodeId];
    const sos = {
      id: `SOS-${++this.sosSeq}`,
      nodeId: targetNodeId,
      sector: targetNode.sector,
      locationName: targetNode.name,
      lat: lat ?? targetNode.lat,
      lng: lng ?? targetNode.lng,
      priority,
      civilians,
      cargo,
      hazardHint,
      status: 'PENDING', // PENDING | ASSIGNED | HANDOFF_ACTIVE | RESOLVED
      assignedVehicles: [],
      handoffId: null,
      createdAt: new Date().toISOString(),
    };

    this.sosQueue.unshift(sos);
    if (this.sosQueue.length > 24) this.sosQueue.length = 24;

    this.sentinel.ingestSosReport(sos);
    this.bus.publish(TOPICS.TELEMETRY_SOS, sos, {
      agent: 'SentinelAgent',
      severity: priority === 'P1' ? 'WARN' : 'INFO',
    });

    this.dispatchForSos(sos, forceMultiModal);
    return sos;
  }

  dispatchForSos(sos, forceMultiModal = false) {
    const idleVehicles = this.vehicles.filter((v) => v.status === 'IDLE');
    if (idleVehicles.length === 0) return;

    // Pick closest truck or rover as primary donor, and idle drones/rovers as receivers
    const sortedByDist = [...idleVehicles].sort(
      (a, b) => haversineKm(a, sos) - haversineKm(b, sos)
    );
    const primary =
      sortedByDist.find((v) => v.mode === 'truck') || sortedByDist[0];
    const receivers = idleVehicles.filter(
      (v) => v.id !== primary.id && v.mode !== primary.mode
    );

    const plan = this.pathfinder.planSupplyChainOption({
      donorVehicle: primary,
      receiverVehicles: receivers,
      targetNodeId: sos.nodeId,
      triggerContext: `SOS Dispatch ${sos.id}`,
    });

    // Optionally prefer multi-modal handoff on initial seed or when direct is blocked/slower
    let chosen = plan.winner;
    if (forceMultiModal) {
      const mm = plan.candidates.find((c) => c.feasible && c.strategy === 'MULTI_MODAL_HANDOFF');
      if (mm) chosen = mm;
    }

    if (!chosen) {
      sos.status = 'PENDING';
      return;
    }

    if (chosen.strategy === 'MULTI_MODAL_HANDOFF') {
      this.activateMultiModalHandoff(sos, primary, chosen, 'Optimal multi-modal relay');
    } else {
      this.assignSingleRoute(sos, primary, chosen.donorRoute, 'DIRECT_DISPATCH');
      this.auditor.recordDecision({
        agent: 'DispatcherAgent',
        title: `Dispatched ${primary.callsign} -> ${sos.locationName}`,
        trigger: `Crowdsourced ${sos.priority} SOS (${sos.id}) for ${sos.cargo}`,
        rationale: `Direct ${primary.mode.toUpperCase()} path cleared Sentinel hazard audit with ETA ${chosen.totalEtaMin}m and risk score ${chosen.totalRisk}.`,
        selectedAction: chosen.label,
        alternatives: plan.candidates.filter((c) => c.label !== chosen.label),
        confidence: 0.93,
        impact: { etaMin: chosen.totalEtaMin, safetyMarginPct: Math.max(60, 100 - chosen.totalRisk) },
        relatedVehicleId: primary.id,
      });
    }
  }

  assignSingleRoute(sos, vehicle, route, tag = 'DISPATCH') {
    vehicle.status = 'EN_ROUTE';
    vehicle.activeRoute = route;
    vehicle.waypointIndex = route.coords.length > 1 ? 1 : 0;
    vehicle.missionId = sos.id;
    vehicle.cargo = sos.cargo;
    vehicle.handoffId = null;

    sos.status = 'ASSIGNED';
    if (!sos.assignedVehicles.includes(vehicle.id)) {
      sos.assignedVehicles.push(vehicle.id);
    }

    this.pathfinder.publishRoutingUpdate(vehicle, route, tag);
  }

  activateMultiModalHandoff(sos, donor, planChoice, triggerDesc) {
    const receiver = planChoice.receiver;
    const handoffId = `HO-${++this.handoffSeq}`;

    const handoff = {
      id: handoffId,
      sosId: sos.id,
      targetNodeId: sos.nodeId,
      targetName: sos.locationName,
      cargo: sos.cargo,
      hubId: planChoice.hubId,
      hubName: planChoice.hubName,
      hubCoord: this.graph.nodesById[planChoice.hubId],
      donorId: donor.id,
      donorCallsign: donor.callsign,
      donorMode: donor.mode,
      receiverId: receiver.id,
      receiverCallsign: receiver.callsign,
      receiverMode: receiver.mode,
      donorArrived: false,
      receiverArrived: false,
      transferProgress: 0, // 0..100
      stage: 'APPROACHING_HUB', // APPROACHING_HUB | TRANSFERRING | LAST_MILE_DELIVERY | COMPLETED
      receiverDeliveryRoute: planChoice.receiverDeliveryRoute,
      etaMin: planChoice.totalEtaMin,
      createdAt: new Date().toISOString(),
    };

    this.handoffs.unshift(handoff);
    if (this.handoffs.length > 16) this.handoffs.length = 16;

    // Assign Leg 1 to donor & intercept route to receiver
    donor.status = 'HANDOFF_APPROACH';
    donor.activeRoute = planChoice.donorRoute;
    donor.waypointIndex = planChoice.donorRoute.coords.length > 1 ? 1 : 0;
    donor.missionId = sos.id;
    donor.cargo = sos.cargo;
    donor.handoffId = handoffId;

    receiver.status = 'HANDOFF_APPROACH';
    receiver.activeRoute = planChoice.receiverInterceptRoute;
    receiver.waypointIndex = planChoice.receiverInterceptRoute.coords.length > 1 ? 1 : 0;
    receiver.missionId = sos.id;
    receiver.cargo = `Awaiting ${sos.cargo}`;
    receiver.handoffId = handoffId;

    sos.status = 'HANDOFF_ACTIVE';
    sos.handoffId = handoffId;
    sos.assignedVehicles = [donor.id, receiver.id];

    this.auditor.stats.handoffsScheduled += 1;

    this.bus.publish(TOPICS.SWARM_HANDOFF, handoff, {
      agent: 'DispatcherAgent',
      severity: 'INFO',
    });
    this.pathfinder.publishRoutingUpdate(donor, planChoice.donorRoute, 'HANDOFF_LEG_1');
    this.pathfinder.publishRoutingUpdate(receiver, planChoice.receiverInterceptRoute, 'HANDOFF_INTERCEPT');

    this.auditor.recordDecision({
      agent: 'DispatcherAgent',
      title: `Multi-Modal Handoff: ${donor.callsign} -> ${receiver.callsign}`,
      trigger: triggerDesc,
      rationale: `${donor.mode.toUpperCase()} corridor to ${sos.locationName} faces hazard impedance or slower detour. Synchronizing cargo transfer at ${planChoice.hubName} so ${receiver.callsign} (${receiver.mode.toUpperCase()}) completes last-mile delivery in ${planChoice.totalEtaMin}m.`,
      selectedAction: planChoice.label,
      alternatives: [],
      confidence: 0.96,
      impact: {
        etaMin: planChoice.totalEtaMin,
        riskScore: planChoice.totalRisk,
        handoffHub: planChoice.hubName,
      },
      relatedVehicleId: donor.id,
      relatedHandoffId: handoffId,
    });
  }

  /**
   * Reacts autonomously when SentinelAgent broadcasts ROUTE_INVALIDATED!
   */
  handleRouteInvalidated(invalidation) {
    const vehicle = this.vehicles.find((v) => v.id === invalidation.vehicleId);
    if (!vehicle) return;

    // Record short-lived red dashed trail for visual feedback on map
    this.invalidatedTrails.push({
      id: `INV-${Date.now()}-${vehicle.id}`,
      vehicleId: vehicle.id,
      coords: invalidation.invalidatedCoords,
      hazardType: invalidation.hazardType,
      expiresAt: Date.now() + 9000,
    });

    const sos = this.sosQueue.find((s) => s.id === vehicle.missionId);
    const targetNodeId = vehicle.activeRoute?.targetNodeId || sos?.nodeId;
    if (!targetNodeId) return;

    // Snap currentNodeId to nearest reachable node for re-pathing
    vehicle.currentNodeId = this.pathfinder.nearestNodeId(vehicle.lat, vehicle.lng, [vehicle.mode]);

    // First try single-mode safe reroute
    const reroute = this.pathfinder.computeVehicleRoute(
      vehicle,
      targetNodeId,
      `Recovery from ${invalidation.hazardType}`
    );

    // Check if vehicle is a ground truck/rover & multi-modal handoff is smarter or required
    const idleReceivers = this.vehicles.filter(
      (v) => v.status === 'IDLE' && v.id !== vehicle.id && v.mode !== vehicle.mode
    );

    if ((!reroute || reroute.riskScore > 25) && idleReceivers.length > 0 && sos && vehicle.status === 'EN_ROUTE') {
      const plan = this.pathfinder.planSupplyChainOption({
        donorVehicle: vehicle,
        receiverVehicles: idleReceivers,
        targetNodeId,
        triggerContext: `ROUTE_INVALIDATED (${invalidation.hazardType})`,
      });

      const mm = plan.candidates.find((c) => c.feasible && c.strategy === 'MULTI_MODAL_HANDOFF');
      if (mm && (!reroute || mm.score < reroute.etaMinutes + reroute.riskScore * 0.45)) {
        this.activateMultiModalHandoff(
          sos,
          vehicle,
          mm,
          `ROUTE_INVALIDATED on ${vehicle.callsign}: ${invalidation.reason}`
        );
        return;
      }
    }

    if (reroute) {
      vehicle.activeRoute = reroute;
      vehicle.waypointIndex = reroute.coords.length > 1 ? 1 : 0;
      this.pathfinder.publishRoutingUpdate(vehicle, reroute, 'INVALIDATION_RECOVERY');

      this.auditor.recordDecision({
        agent: 'PathfinderAgent',
        title: `Rerouted ${vehicle.callsign} around ${invalidation.hazardType}`,
        trigger: `ROUTE_INVALIDATED (${invalidation.hazardId}): ${invalidation.reason}`,
        rationale: `Sentinel detected trajectory intersection with ${invalidation.severity} ${invalidation.hazardType}. Pathfinder computed safe bypass via ${reroute.nodeIds.length} waypoints (${reroute.distanceKm} km, ETA ${reroute.etaMinutes}m).`,
        selectedAction: `Bypass Route ${reroute.id} (${reroute.nodeIds.join(' -> ')})`,
        alternatives: [
          {
            label: `Original Route ${invalidation.routeId}`,
            feasible: false,
            totalEtaMin: Infinity,
            totalRisk: 100,
            blockReason: invalidation.reason,
          },
        ],
        confidence: 0.95,
        impact: { newEtaMin: reroute.etaMinutes, riskScore: reroute.riskScore },
        relatedVehicleId: vehicle.id,
      });
    } else {
      // Hold in place until hazard clears or drone takes over
      vehicle.status = 'IDLE';
      vehicle.activeRoute = null;
      this.auditor.recordDecision({
        agent: 'PathfinderAgent',
        title: `${vehicle.callsign} Held at Safe Perimeter`,
        trigger: `ROUTE_INVALIDATED (${invalidation.hazardId}): No safe ${vehicle.mode} corridor`,
        rationale: `All ${vehicle.mode} edges to ${targetNodeId} are severed by ${invalidation.hazardType}. Unit holding position to preserve fleet survivability while awaiting aerial or amphibious relay.`,
        selectedAction: 'Safe-Hold Perimeter & Await Relay',
        alternatives: [],
        confidence: 0.91,
        relatedVehicleId: vehicle.id,
      });
    }
  }

  /**
   * Executes Chaos Injection Simulator actions from the Command UI!
   */
  injectChaos({ type, lat = null, lng = null }) {
    let summary = '';

    if (type === 'FLASH_FLOOD') {
      const targetLat = lat ?? 37.785;
      const targetLng = lng ?? -122.408;
      this.sentinel.addHazardSeed({
        id: `HZ-FLOOD-${Date.now().toString().slice(-4)}`,
        name: 'Simulated Flash Flood Cell',
        hazardType: 'FLASH_FLOOD',
        lat: targetLat,
        lng: targetLng,
        baseRadiusKm: 1.05,
        baseSeverity: 'CRITICAL',
        sources: ['CHAOS_SIM', 'OPEN_METEO', 'SOS_CROWD'],
      });
      summary = 'Injected CRITICAL Flash Flood polygon across Downtown/Embarcadero corridors';
    } else if (type === 'BRIDGE_COLLAPSE') {
      this.sentinel.blockEdge('E-EMBARC-BAYW', 'BRG-BAY-W');
      this.sentinel.blockEdge('E-BAYW-TREAS', 'BRG-BAY-W');
      summary = 'Severed Bay Bridge West Span — ground crossings invalidated, forcing aerial/amphibious relays';
    } else if (type === 'WILDFIRE_SMOKE') {
      this.sentinel.addHazardSeed({
        id: `HZ-PLUME-${Date.now().toString().slice(-4)}`,
        name: 'Toxic Chemical & Wildfire Plume',
        hazardType: 'TOXIC_PLUME',
        lat: lat ?? 37.758,
        lng: lng ?? -122.422,
        baseRadiusKm: 1.1,
        baseSeverity: 'CRITICAL',
        sources: ['CHAOS_SIM', 'AIR_QUALITY_SENSOR'],
      });
      summary = 'Spawned drifting CRITICAL Toxic Plume over Central Mission/SFGH corridor';
    } else if (type === 'SEVERE_STORM') {
      this.sentinel.setChaosIntensity(Math.max(0.85, this.sentinel.chaosIntensity));
      this.sentinel.addHazardSeed({
        id: `HZ-STORM-${Date.now().toString().slice(-4)}`,
        name: 'Severe Microburst Wind Shear',
        hazardType: 'SEVERE_STORM',
        lat: lat ?? 37.812,
        lng: lng ?? -122.365,
        baseRadiusKm: 1.65,
        baseSeverity: 'CRITICAL',
        sources: ['CHAOS_SIM', 'OPEN_METEO'],
      });
      summary = 'Triggered Severe Microburst (>45kt wind shear) grounding UAVs over Bay Center';
    } else if (type === 'GPS_BLACKOUT') {
      this.sentinel.addHazardSeed({
        id: `HZ-GNSS-${Date.now().toString().slice(-4)}`,
        name: 'GNSS / Comms Jamming Zone',
        hazardType: 'GPS_BLACKOUT',
        lat: lat ?? 37.775,
        lng: lng ?? -122.445,
        baseRadiusKm: 1.4,
        baseSeverity: 'CRITICAL',
        sources: ['CHAOS_SIM', 'VEHICLE_GPS'],
      });
      summary = 'Injected GNSS Blackout — Sentinel widened hazard uncertainty buffers';
    } else if (type === 'MASS_SOS_SURGE') {
      const surgeZones = ['ZONE-TENDERLOIN', 'ZONE-HUNTERS', 'MED-UCSF', 'ZONE-WEST-OAK', 'ZONE-MARINA'];
      for (let i = 0; i < 4; i++) {
        const zn = surgeZones[Math.floor(Math.random() * surgeZones.length)];
        this.createSosMission({ nodeId: zn, priority: 'P1' });
      }
      summary = 'Mass SOS Surge: 4 simultaneous P1 civilian distress beacons injected';
    } else if (type === 'CUSTOM_SOS') {
      const created = this.createSosMission({ lat, lng, priority: 'P1' });
      summary = `Manual SOS Beacon ${created.id} dropped near ${created.locationName}`;
    } else if (type === 'RESET') {
      this.sentinel.resetChaos();
      this.invalidatedTrails = [];
      summary = 'Theater reset to baseline Open-Meteo conditions';
    }

    this.bus.publish(
      TOPICS.CHAOS_INJECTED,
      { type, summary, chaosIntensity: this.sentinel.chaosIntensity },
      { agent: 'ChaosSimulator', severity: type === 'RESET' ? 'INFO' : 'WARN' }
    );

    // Immediately re-audit routes after chaos injection so ROUTE_INVALIDATED fires instantaneously!
    this.sentinel.recomputeHazardLayer();
    this.sentinel.auditActiveRoutes(this.vehicles);

    return { ok: true, type, summary };
  }

  /**
   * Main 500ms simulation tick:
   *  - Advances vehicles along active polylines
   *  - Progresses multi-modal handoffs at hubs
   *  - Feeds Sentinel GPS telemetry & runs dynamic hazard polygon + ROUTE_INVALIDATED audit
   */
  tick() {
    const now = Date.now();
    const dtHours = Math.min(2, Math.max(0.1, (now - this.lastTickMs) / 1000)) / 3600;
    this.lastTickMs = now;

    // Clean expired invalidated route flashes
    this.invalidatedTrails = this.invalidatedTrails.filter((t) => t.expiresAt > now);

    // Advance vehicles
    for (const v of this.vehicles) {
      if (v.status === 'IDLE' || v.status === 'TRANSFERRING' || !v.activeRoute) {
        v.actualSpeedKmh = 0;
        continue;
      }

      const coords = v.activeRoute.coords;
      if (!coords || v.waypointIndex >= coords.length) {
        this.onVehicleArrived(v);
        continue;
      }

      const target = coords[v.waypointIndex];
      const distToNext = haversineKm(v, target);
      // Scale simulation speed 6x so demo movement is brisk and observable in real time
      const simMultiplier = 6.5;
      const stepKm = v.speedKmh * simMultiplier * dtHours;

      v.actualSpeedKmh = Math.round(v.speedKmh * (0.9 + Math.random() * 0.14));
      v.batteryOrFuelPct = Math.max(12, Number((v.batteryOrFuelPct - 0.015).toFixed(2)));

      if (distToNext <= stepKm || distToNext < 0.02) {
        v.lat = target.lat;
        v.lng = target.lng;
        if (target.nodeId) v.currentNodeId = target.nodeId;
        v.waypointIndex += 1;
        if (v.waypointIndex >= coords.length) {
          this.onVehicleArrived(v);
        }
      } else {
        const ratio = stepKm / distToNext;
        const nextPos = interpolateCoord(v, target, ratio);
        const dLng = target.lng - v.lng;
        const dLat = target.lat - v.lat;
        v.headingDeg = Math.round(((Math.atan2(dLng, dLat) * 180) / Math.PI + 360) % 360);
        v.lat = nextPos.lat;
        v.lng = nextPos.lng;
      }
    }

    // Advance active multi-modal transfers
    for (const ho of this.handoffs) {
      if (ho.stage === 'TRANSFERRING') {
        ho.transferProgress = Math.min(100, ho.transferProgress + 25);
        if (ho.transferProgress >= 100) {
          this.completeHandoffTransfer(ho);
        }
      }
    }

    // Feed telemetry into Sentinel & audit routes
    this.sentinel.ingestGpsBatch(this.vehicles);
    this.sentinel.recomputeHazardLayer();
    this.sentinel.auditActiveRoutes(this.vehicles);

    this.bus.publish(
      TOPICS.TELEMETRY_GPS,
      {
        vehicles: this.getFleetSnapshot(),
        gpsHealth: this.sentinel.gpsHealth,
      },
      { agent: 'SentinelAgent', severity: 'INFO' }
    );

    // Keep theater alive: periodically dispatch pending SOS or generate a new SOS under chaos
    const pendingSos = this.sosQueue.filter((s) => s.status === 'PENDING');
    for (const s of pendingSos) {
      this.dispatchForSos(s);
    }

    const activeSosCount = this.sosQueue.filter((s) => s.status !== 'RESOLVED').length;
    const spawnIntervalMs = Math.max(6000, 18000 - this.sentinel.chaosIntensity * 11000);
    if (activeSosCount < 5 && now - this.lastAutoSosMs > spawnIntervalMs) {
      this.lastAutoSosMs = now;
      this.createSosMission({ priority: this.sentinel.chaosIntensity > 0.5 ? 'P1' : 'P2' });
    }
  }

  onVehicleArrived(vehicle) {
    if (vehicle.status === 'HANDOFF_APPROACH' && vehicle.handoffId) {
      const ho = this.handoffs.find((h) => h.id === vehicle.handoffId);
      if (ho) {
        vehicle.status = 'TRANSFERRING';
        vehicle.activeRoute = null;
        if (vehicle.id === ho.donorId) ho.donorArrived = true;
        if (vehicle.id === ho.receiverId) ho.receiverArrived = true;

        if (ho.donorArrived && ho.receiverArrived && ho.stage === 'APPROACHING_HUB') {
          ho.stage = 'TRANSFERRING';
          ho.transferProgress = 15;
          this.bus.publish(TOPICS.SWARM_HANDOFF, { ...ho }, { agent: 'DispatcherAgent', severity: 'INFO' });
        }
        return;
      }
    }

    // Completed mission delivery!
    const sos = this.sosQueue.find((s) => s.id === vehicle.missionId);
    if (sos && sos.status !== 'RESOLVED') {
      sos.status = 'RESOLVED';
      sos.resolvedAt = new Date().toISOString();
      this.auditor.stats.sosResolved += 1;
      this.bus.publish(TOPICS.TELEMETRY_SOS, { ...sos }, { agent: 'DispatcherAgent', severity: 'INFO' });
    }

    if (vehicle.handoffId) {
      const ho = this.handoffs.find((h) => h.id === vehicle.handoffId);
      if (ho && ho.stage !== 'COMPLETED') {
        ho.stage = 'COMPLETED';
        ho.completedAt = new Date().toISOString();
        this.auditor.stats.handoffsCompleted += 1;
        this.bus.publish(TOPICS.SWARM_HANDOFF, { ...ho }, { agent: 'DispatcherAgent', severity: 'INFO' });
      }
    }

    vehicle.status = 'IDLE';
    vehicle.activeRoute = null;
    vehicle.missionId = null;
    vehicle.cargo = null;
    vehicle.handoffId = null;
    vehicle.batteryOrFuelPct = Math.min(100, vehicle.batteryOrFuelPct + 8);
  }

  completeHandoffTransfer(ho) {
    const donor = this.vehicles.find((v) => v.id === ho.donorId);
    const receiver = this.vehicles.find((v) => v.id === ho.receiverId);

    if (donor) {
      donor.status = 'IDLE';
      donor.activeRoute = null;
      donor.missionId = null;
      donor.cargo = null;
      donor.handoffId = null;
    }

    if (receiver) {
      const freshRoute =
        this.pathfinder.computeVehicleRoute(
          receiver,
          ho.targetNodeId,
          `Multi-Modal Last Mile (${ho.id})`
        ) || ho.receiverDeliveryRoute;

      receiver.status = 'DELIVERING';
      receiver.activeRoute = freshRoute;
      receiver.waypointIndex = freshRoute.coords.length > 1 ? 1 : 0;
      receiver.cargo = ho.cargo;
      this.pathfinder.publishRoutingUpdate(receiver, freshRoute, 'HANDOFF_LAST_MILE');
    }

    ho.stage = 'LAST_MILE_DELIVERY';
    this.bus.publish(TOPICS.SWARM_HANDOFF, { ...ho }, { agent: 'DispatcherAgent', severity: 'INFO' });
  }

  getFleetSnapshot() {
    return this.vehicles.map((v) => ({
      id: v.id,
      callsign: v.callsign,
      mode: v.mode,
      label: v.label,
      lat: Number(v.lat.toFixed(6)),
      lng: Number(v.lng.toFixed(6)),
      headingDeg: v.headingDeg,
      actualSpeedKmh: v.actualSpeedKmh,
      batteryOrFuelPct: Math.round(v.batteryOrFuelPct),
      status: v.status,
      missionId: v.missionId,
      cargo: v.cargo,
      handoffId: v.handoffId,
      activeRoute: v.activeRoute
        ? {
            id: v.activeRoute.id,
            targetNodeId: v.activeRoute.targetNodeId,
            etaMinutes: v.activeRoute.etaMinutes,
            distanceKm: v.activeRoute.distanceKm,
            riskScore: v.activeRoute.riskScore,
            coords: v.activeRoute.coords,
          }
        : null,
    }));
  }
}
