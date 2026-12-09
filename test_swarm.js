import assert from 'assert';
import { SwarmBus, TOPICS } from './bus.js';
import { buildTheaterGraph } from './network.js';
import { SentinelAgent } from './agents/sentinel.js';
import { PathfinderAgent } from './agents/pathfinder.js';
import { AuditorAgent } from './agents/auditor.js';
import { DispatcherAgent } from './agents/dispatcher.js';

console.log('Running AEGIS-SWARM Multi-Agent Engine Verification...');

const bus = new SwarmBus();
const graph = buildTheaterGraph();
const sentinel = new SentinelAgent({ bus, graph });
const pathfinder = new PathfinderAgent({ bus, graph, sentinel });
const auditor = new AuditorAgent({ bus });
const dispatcher = new DispatcherAgent({ bus, graph, sentinel, pathfinder, auditor });

let routeInvalidatedCount = 0;
let routingUpdateCount = 0;
let handoffCount = 0;

bus.subscribe(TOPICS.ROUTE_INVALIDATED, () => {
  routeInvalidatedCount += 1;
});
bus.subscribe(TOPICS.SWARM_ROUTING, () => {
  routingUpdateCount += 1;
});
bus.subscribe(TOPICS.SWARM_HANDOFF, () => {
  handoffCount += 1;
});

sentinel.recomputeHazardLayer();
assert(sentinel.hazardCollection.features.length >= 2, 'Expected baseline hazard risk polygons');

dispatcher.seedInitialTheater();
assert(dispatcher.sosQueue.length === 3, 'Expected 3 seeded SOS missions');
assert(handoffCount >= 1, 'Expected at least 1 multi-modal handoff scheduled on seed');

// Place TRUCK-01 on an active route across Embarcadero -> Bay Bridge -> West Oakland
const truck = dispatcher.vehicles.find((v) => v.id === 'TRUCK-01');
const bridgeRoute = pathfinder.computeVehicleRoute(
  { ...truck, currentNodeId: 'HUB-EMBARCADERO', lat: 37.7955, lng: -122.3937 },
  'ZONE-WEST-OAK',
  'Test Bridge Crossing'
);
assert(bridgeRoute && bridgeRoute.nodeIds.includes('BRG-BAY-W'), 'Expected initial route via Bay Bridge West Span');

truck.status = 'EN_ROUTE';
truck.activeRoute = bridgeRoute;
truck.waypointIndex = 1;
truck.currentNodeId = 'HUB-EMBARCADERO';
truck.lat = 37.7955;
truck.lng = -122.3937;
truck.missionId = dispatcher.sosQueue[0].id;

// Inject Bridge Collapse -> Sentinel must broadcast ROUTE_INVALIDATED & Pathfinder/Dispatcher must react
dispatcher.injectChaos({ type: 'BRIDGE_COLLAPSE' });

assert(routeInvalidatedCount >= 1, `Expected ROUTE_INVALIDATED event, got ${routeInvalidatedCount}`);
assert(routingUpdateCount >= 2, `Expected reroute updates, got ${routingUpdateCount}`);
assert(auditor.getDecisions().length >= 3, 'Expected Explainable Swarm Decisions (XAI) recorded');

// Verify Chaos Intensity slider scales hazard polygon radius
const radiusBefore = sentinel.hazardCollection.features[0].properties.radiusKm;
sentinel.setChaosIntensity(0.95);
const radiusAfter = sentinel.hazardCollection.features[0].properties.radiusKm;
assert(radiusAfter > radiusBefore, `Expected hazard radius expansion under chaos (${radiusBefore} -> ${radiusAfter})`);

sentinel.stop();
console.log('ALL TESTS PASSED:', {
  hazardFeatures: sentinel.hazardCollection.features.length,
  routeInvalidatedCount,
  routingUpdateCount,
  handoffCount,
  xaiDecisions: auditor.getDecisions().length,
  radiusExpansion: `${radiusBefore}km -> ${radiusAfter}km`,
});
