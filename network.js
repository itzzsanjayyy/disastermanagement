import { haversineKm } from './spatial.js';

/**
 * San Francisco / Oakland / Marin Emergency Logistics Theater
 * Nodes represent Depots, Multi-Modal Handoff Hubs, Hospitals, Bridges, and Disaster Sectors.
 */
export const THEATER_NODES = [
  // Supply Depots
  { id: 'DEPOT-SFO', name: 'SFO Heavy Logistics Hub', type: 'depot', lat: 37.6213, lng: -122.379, sector: 'South' },
  { id: 'DEPOT-OAK', name: 'Port of Oakland Base', type: 'depot', lat: 37.7955, lng: -122.279, sector: 'East Bay' },
  { id: 'DEPOT-PRESIDIO', name: 'Presidio Air & Ground Base', type: 'depot', lat: 37.7989, lng: -122.4662, sector: 'North' },

  // Multi-Modal Handoff Hubs (Truck <-> Drone / Rover Transfer Pads)
  { id: 'HUB-EMBARCADERO', name: 'Embarcadero Air-Ground Hub', type: 'handoff', lat: 37.7955, lng: -122.3937, sector: 'Northeast SF' },
  { id: 'HUB-MISSION', name: 'Mission Heliport & Staging', type: 'handoff', lat: 37.7599, lng: -122.4148, sector: 'Central SF' },
  { id: 'HUB-TREASURE', name: 'Treasure Island Relay', type: 'handoff', lat: 37.8236, lng: -122.3706, sector: 'Bay Center' },
  { id: 'HUB-ALAMEDA', name: 'Alameda Seaplane Hub', type: 'handoff', lat: 37.7845, lng: -122.301, sector: 'East Bay' },
  { id: 'HUB-SUNSET', name: 'Golden Gate Park Staging', type: 'handoff', lat: 37.7694, lng: -122.4862, sector: 'West SF' },

  // Medical & Target Priority Zones
  { id: 'MED-UCSF', name: 'UCSF Medical Center', type: 'hospital', lat: 37.7631, lng: -122.4586, sector: 'West SF' },
  { id: 'MED-SFGH', name: 'Zuckerberg SF General', type: 'hospital', lat: 37.7555, lng: -122.4045, sector: 'Central SF' },
  { id: 'MED-ALTA', name: 'Alta Bates Summit Med', type: 'hospital', lat: 37.8563, lng: -122.2575, sector: 'Berkeley' },
  { id: 'ZONE-MARINA', name: 'Marina Flood Sector', type: 'zone', lat: 37.8037, lng: -122.4368, sector: 'North SF' },
  { id: 'ZONE-TENDERLOIN', name: 'Civic / Tenderloin Grid', type: 'zone', lat: 37.7833, lng: -122.4167, sector: 'Downtown SF' },
  { id: 'ZONE-HUNTERS', name: 'Hunters Point Sector', type: 'zone', lat: 37.7295, lng: -122.3725, sector: 'Southeast SF' },
  { id: 'ZONE-SAUSALITO', name: 'Sausalito Marin Landing', type: 'zone', lat: 37.8591, lng: -122.4853, sector: 'Marin' },
  { id: 'ZONE-WEST-OAK', name: 'West Oakland Terminal', type: 'zone', lat: 37.8135, lng: -122.293, sector: 'East Bay' },
  { id: 'ZONE-DALY', name: 'Daly City Coastal Ridge', type: 'zone', lat: 37.6879, lng: -122.4702, sector: 'South West' },

  // Critical Bridges & Highway Junctions
  { id: 'JCT-101-S', name: 'US-101 South Junction', type: 'junction', lat: 37.7115, lng: -122.3985, sector: 'South SF' },
  { id: 'JCT-280', name: 'I-280 Alemany Interchange', type: 'junction', lat: 37.7324, lng: -122.4265, sector: 'South Central' },
  { id: 'BRG-BAY-W', name: 'Bay Bridge West Span', type: 'bridge', lat: 37.7983, lng: -122.3778, sector: 'Bay Span' },
  { id: 'BRG-BAY-E', name: 'Bay Bridge East Span', type: 'bridge', lat: 37.8195, lng: -122.341, sector: 'Bay Span' },
  { id: 'BRG-GG', name: 'Golden Gate Bridge Span', type: 'bridge', lat: 37.8199, lng: -122.4783, sector: 'North Span' },
];

const RAW_EDGES = [
  // Ground + Rover Highway / Arterial Network
  { id: 'E-SFO-101', from: 'DEPOT-SFO', to: 'JCT-101-S', modes: ['truck', 'rover', 'drone'], kind: 'highway' },
  { id: 'E-SFO-DALY', from: 'DEPOT-SFO', to: 'ZONE-DALY', modes: ['truck', 'rover', 'drone'], kind: 'highway' },
  { id: 'E-DALY-280', from: 'ZONE-DALY', to: 'JCT-280', modes: ['truck', 'rover', 'drone'], kind: 'highway' },
  { id: 'E-DALY-SUNSET', from: 'ZONE-DALY', to: 'HUB-SUNSET', modes: ['truck', 'rover', 'drone'], kind: 'arterial' },
  { id: 'E-101-HUNTERS', from: 'JCT-101-S', to: 'ZONE-HUNTERS', modes: ['truck', 'rover', 'drone'], kind: 'arterial' },
  { id: 'E-101-280', from: 'JCT-101-S', to: 'JCT-280', modes: ['truck', 'rover'], kind: 'highway' },
  { id: 'E-101-SFGH', from: 'JCT-101-S', to: 'MED-SFGH', modes: ['truck', 'rover'], kind: 'highway' },
  { id: 'E-280-MISSION', from: 'JCT-280', to: 'HUB-MISSION', modes: ['truck', 'rover'], kind: 'arterial' },
  { id: 'E-280-UCSF', from: 'JCT-280', to: 'MED-UCSF', modes: ['truck', 'rover'], kind: 'arterial' },
  { id: 'E-SFGH-MISSION', from: 'MED-SFGH', to: 'HUB-MISSION', modes: ['truck', 'rover', 'drone'], kind: 'arterial' },
  { id: 'E-SFGH-HUNTERS', from: 'MED-SFGH', to: 'ZONE-HUNTERS', modes: ['truck', 'rover', 'drone'], kind: 'arterial' },
  { id: 'E-MISSION-TEND', from: 'HUB-MISSION', to: 'ZONE-TENDERLOIN', modes: ['truck', 'rover', 'drone'], kind: 'arterial' },
  { id: 'E-MISSION-UCSF', from: 'HUB-MISSION', to: 'MED-UCSF', modes: ['truck', 'rover', 'drone'], kind: 'arterial' },
  { id: 'E-UCSF-SUNSET', from: 'MED-UCSF', to: 'HUB-SUNSET', modes: ['truck', 'rover', 'drone'], kind: 'arterial' },
  { id: 'E-SUNSET-PRES', from: 'HUB-SUNSET', to: 'DEPOT-PRESIDIO', modes: ['truck', 'rover', 'drone'], kind: 'arterial' },
  { id: 'E-PRES-MARINA', from: 'DEPOT-PRESIDIO', to: 'ZONE-MARINA', modes: ['truck', 'rover', 'drone'], kind: 'arterial' },
  { id: 'E-MARINA-TEND', from: 'ZONE-MARINA', to: 'ZONE-TENDERLOIN', modes: ['truck', 'rover', 'drone'], kind: 'arterial' },
  { id: 'E-MARINA-EMBARC', from: 'ZONE-MARINA', to: 'HUB-EMBARCADERO', modes: ['truck', 'rover', 'drone'], kind: 'coastal' },
  { id: 'E-TEND-EMBARC', from: 'ZONE-TENDERLOIN', to: 'HUB-EMBARCADERO', modes: ['truck', 'rover', 'drone'], kind: 'arterial' },
  { id: 'E-MISSION-EMBARC', from: 'HUB-MISSION', to: 'HUB-EMBARCADERO', modes: ['truck', 'rover', 'drone'], kind: 'arterial' },
  { id: 'E-TEND-UCSF', from: 'ZONE-TENDERLOIN', to: 'MED-UCSF', modes: ['truck', 'rover'], kind: 'arterial' },

  // Bridges (Critical Bottlenecks!)
  { id: 'E-PRES-GG', from: 'DEPOT-PRESIDIO', to: 'BRG-GG', modes: ['truck', 'rover', 'drone'], kind: 'bridge' },
  { id: 'E-GG-SAUS', from: 'BRG-GG', to: 'ZONE-SAUSALITO', modes: ['truck', 'rover', 'drone'], kind: 'bridge' },
  { id: 'E-EMBARC-BAYW', from: 'HUB-EMBARCADERO', to: 'BRG-BAY-W', modes: ['truck', 'rover', 'drone'], kind: 'bridge' },
  { id: 'E-BAYW-TREAS', from: 'BRG-BAY-W', to: 'HUB-TREASURE', modes: ['truck', 'rover', 'drone'], kind: 'bridge' },
  { id: 'E-TREAS-BAYE', from: 'HUB-TREASURE', to: 'BRG-BAY-E', modes: ['truck', 'rover', 'drone'], kind: 'bridge' },
  { id: 'E-BAYE-WOAK', from: 'BRG-BAY-E', to: 'ZONE-WEST-OAK', modes: ['truck', 'rover', 'drone'], kind: 'bridge' },

  // East Bay Network
  { id: 'E-WOAK-OAK', from: 'ZONE-WEST-OAK', to: 'DEPOT-OAK', modes: ['truck', 'rover', 'drone'], kind: 'highway' },
  { id: 'E-WOAK-ALTA', from: 'ZONE-WEST-OAK', to: 'MED-ALTA', modes: ['truck', 'rover', 'drone'], kind: 'highway' },
  { id: 'E-OAK-ALAM', from: 'DEPOT-OAK', to: 'HUB-ALAMEDA', modes: ['truck', 'rover', 'drone'], kind: 'arterial' },
  { id: 'E-ALAM-WOAK', from: 'HUB-ALAMEDA', to: 'ZONE-WEST-OAK', modes: ['truck', 'rover', 'drone'], kind: 'arterial' },

  // Amphibious Rover Water/Coastal Fording Links (Bypass collapsed bridges / flooded shore!)
  { id: 'E-ROVER-EMBARC-ALAM', from: 'HUB-EMBARCADERO', to: 'HUB-ALAMEDA', modes: ['rover', 'drone'], kind: 'amphibious', baseCostFactor: 1.5 },
  { id: 'E-ROVER-ALAM-HUNTERS', from: 'HUB-ALAMEDA', to: 'ZONE-HUNTERS', modes: ['rover', 'drone'], kind: 'amphibious', baseCostFactor: 1.55 },
  { id: 'E-ROVER-MARINA-SAUS', from: 'ZONE-MARINA', to: 'ZONE-SAUSALITO', modes: ['rover', 'drone'], kind: 'amphibious', baseCostFactor: 1.6 },

  // Dedicated Low-Altitude UAV Aerial Corridors (Drone-only fast skyways)
  { id: 'E-AIR-SFO-HUNTERS', from: 'DEPOT-SFO', to: 'ZONE-HUNTERS', modes: ['drone'], kind: 'aerial', baseCostFactor: 0.9 },
  { id: 'E-AIR-HUNTERS-EMBARC', from: 'ZONE-HUNTERS', to: 'HUB-EMBARCADERO', modes: ['drone'], kind: 'aerial', baseCostFactor: 0.9 },
  { id: 'E-AIR-MISSION-SAUS', from: 'HUB-MISSION', to: 'ZONE-SAUSALITO', modes: ['drone'], kind: 'aerial', baseCostFactor: 0.95 },
  { id: 'E-AIR-TREAS-ALTA', from: 'HUB-TREASURE', to: 'MED-ALTA', modes: ['drone'], kind: 'aerial', baseCostFactor: 0.9 },
  { id: 'E-AIR-TREAS-MARINA', from: 'HUB-TREASURE', to: 'ZONE-MARINA', modes: ['drone'], kind: 'aerial', baseCostFactor: 0.9 },
  { id: 'E-AIR-PRES-TREAS', from: 'DEPOT-PRESIDIO', to: 'HUB-TREASURE', modes: ['drone'], kind: 'aerial', baseCostFactor: 0.9 },
  { id: 'E-AIR-SUNSET-MARINA', from: 'HUB-SUNSET', to: 'ZONE-MARINA', modes: ['drone'], kind: 'aerial', baseCostFactor: 0.9 },
  { id: 'E-AIR-ALAM-TREAS', from: 'HUB-ALAMEDA', to: 'HUB-TREASURE', modes: ['drone'], kind: 'aerial', baseCostFactor: 0.9 },
  { id: 'E-AIR-EMBARC-ALTA', from: 'HUB-EMBARCADERO', to: 'MED-ALTA', modes: ['drone'], kind: 'aerial', baseCostFactor: 0.92 },
  { id: 'E-AIR-SFGH-TEND', from: 'MED-SFGH', to: 'ZONE-TENDERLOIN', modes: ['drone'], kind: 'aerial', baseCostFactor: 0.9 },
  { id: 'E-AIR-UCSF-MARINA', from: 'MED-UCSF', to: 'ZONE-MARINA', modes: ['drone'], kind: 'aerial', baseCostFactor: 0.9 },
];

export function buildTheaterGraph() {
  const nodesById = Object.fromEntries(THEATER_NODES.map((n) => [n.id, n]));
  const adjacency = new Map();
  for (const n of THEATER_NODES) {
    adjacency.set(n.id, []);
  }

  const edges = RAW_EDGES.map((e) => {
    const a = nodesById[e.from];
    const b = nodesById[e.to];
    const distanceKm = Number(haversineKm(a, b).toFixed(3));
    const baseCostFactor = e.baseCostFactor || 1.0;

    adjacency.get(e.from).push({ id: e.id, from: e.from, to: e.to, modes: e.modes, kind: e.kind, distanceKm, baseCostFactor });
    adjacency.get(e.to).push({ id: e.id, from: e.to, to: e.from, modes: e.modes, kind: e.kind, distanceKm, baseCostFactor });

    return {
      ...e,
      distanceKm,
      baseCostFactor,
      coords: [
        [a.lat, a.lng],
        [b.lat, b.lng],
      ],
    };
  });

  return { nodes: THEATER_NODES, nodesById, edges, adjacency };
}

export const INITIAL_FLEET = [
  {
    id: 'TRUCK-01',
    callsign: 'TITAN-1',
    mode: 'truck',
    label: 'Heavy 6x6 Supply Truck',
    homeNodeId: 'DEPOT-SFO',
    currentNodeId: 'DEPOT-SFO',
    speedKmh: 58,
    maxPayloadKg: 800,
    batteryOrFuelPct: 94,
  },
  {
    id: 'TRUCK-02',
    callsign: 'TITAN-2',
    mode: 'truck',
    label: 'Heavy Medical Freight',
    homeNodeId: 'DEPOT-OAK',
    currentNodeId: 'DEPOT-OAK',
    speedKmh: 56,
    maxPayloadKg: 750,
    batteryOrFuelPct: 89,
  },
  {
    id: 'TRUCK-03',
    callsign: 'TITAN-3',
    mode: 'truck',
    label: 'Mobile Command Carrier',
    homeNodeId: 'DEPOT-PRESIDIO',
    currentNodeId: 'DEPOT-PRESIDIO',
    speedKmh: 54,
    maxPayloadKg: 600,
    batteryOrFuelPct: 92,
  },
  {
    id: 'DRONE-01',
    callsign: 'VALKYRIE-1',
    mode: 'drone',
    label: 'VTOL Cargo UAV',
    homeNodeId: 'HUB-EMBARCADERO',
    currentNodeId: 'HUB-EMBARCADERO',
    speedKmh: 112,
    maxPayloadKg: 40,
    batteryOrFuelPct: 98,
  },
  {
    id: 'DRONE-02',
    callsign: 'VALKYRIE-2',
    mode: 'drone',
    label: 'VTOL Trauma UAV',
    homeNodeId: 'HUB-MISSION',
    currentNodeId: 'HUB-MISSION',
    speedKmh: 115,
    maxPayloadKg: 35,
    batteryOrFuelPct: 96,
  },
  {
    id: 'DRONE-03',
    callsign: 'VALKYRIE-3',
    mode: 'drone',
    label: 'Long-Range Relay UAV',
    homeNodeId: 'HUB-TREASURE',
    currentNodeId: 'HUB-TREASURE',
    speedKmh: 108,
    maxPayloadKg: 45,
    batteryOrFuelPct: 91,
  },
  {
    id: 'ROVER-01',
    callsign: 'AMPHIB-1',
    mode: 'rover',
    label: 'Amphibious Rescue UGV',
    homeNodeId: 'HUB-ALAMEDA',
    currentNodeId: 'HUB-ALAMEDA',
    speedKmh: 44,
    maxPayloadKg: 140,
    batteryOrFuelPct: 93,
  },
  {
    id: 'ROVER-02',
    callsign: 'AMPHIB-2',
    mode: 'rover',
    label: 'All-Terrain Hazmat UGV',
    homeNodeId: 'HUB-SUNSET',
    currentNodeId: 'HUB-SUNSET',
    speedKmh: 42,
    maxPayloadKg: 130,
    batteryOrFuelPct: 90,
  },
];
