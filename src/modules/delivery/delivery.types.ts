import type { Polygon, MultiPolygon } from "geojson";

export type DeliveryGeometry = Polygon | MultiPolygon;

export type DeliveryGeometryStatus =
  | "DRAFT_UNVERIFIED"
  | "VERIFIED";

export interface DeliveryCoordinates {
  lat: number;
  lng: number;
}

export interface DeliveryGeometryZone {
  code: string;
  name: string;
  geometry: DeliveryGeometry;
  geometryVersion: number;
  geometryStatus: DeliveryGeometryStatus;
  isActive: boolean;
}

export type DeliveryGeometryResult =
  | {
      status: "COVERED";
      zone: DeliveryGeometryZone;
    }
  | {
      status: "OUTSIDE_COVERAGE";
    }
  | {
      status: "AMBIGUOUS_ZONE";
      zones: DeliveryGeometryZone[];
    }
  | {
      status: "ZONE_INACTIVE";
      zone: DeliveryGeometryZone;
    }
  | {
      status: "ZONE_UNVERIFIED";
      zone: DeliveryGeometryZone;
    };
