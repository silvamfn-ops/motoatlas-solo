export interface ReplayPoint {
  lat: number;
  lon: number;
  ele?: number;
  time?: number;
  speed?: number;
  lean?: number;
  distance?: number;
}

export interface ReplayWaypoint {
  name: string;
  lat: number;
  lon: number;
  ele?: number;
  description?: string;
  index?: number;
}

export interface ReplayCorner {
  id?: string;
  name?: string;
  angle?: number;
  leanAngle?: number;
  severity?: string;
  index: number;
  lat?: number;
  lon?: number;
}

export interface ReplayStop {
  id?: string;
  name?: string;
  durationSec?: number;
  startIndex: number;
  endIndex?: number;
  lat?: number;
  lon?: number;
}
