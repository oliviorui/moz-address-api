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

export type DeliveryRateVersionStatus =
  | "DRAFT"
  | "ACTIVE"
  | "ARCHIVED";

export interface DeliveryZoneRecord
  extends DeliveryGeometryZone {
  slug: string;
  description: string | null;
  color: string | null;
}

export interface DeliveryRateVersionRecord {
  id: string;
  version: number;
  name: string;
  currency: string;
  status: DeliveryRateVersionStatus;
  validFrom: Date | null;
  validUntil: Date | null;
}

export interface DeliveryRateRecord {
  id: string;
  versionId: string;
  originZoneCode: string;
  destinationZoneCode: string;
  amount: string;
}

export interface DeliveryRepository {
  withSnapshot?<T>(
    operation: (
      repository: DeliveryRepository
    ) => Promise<T>
  ): Promise<T>;

  listZones(): Promise<DeliveryZoneRecord[]>;

  findZoneByCode(
    code: string
  ): Promise<DeliveryZoneRecord | null>;

  listActiveRateVersions(
    at: Date
  ): Promise<DeliveryRateVersionRecord[]>;

  findRate(
    versionId: string,
    originZoneCode: string,
    destinationZoneCode: string
  ): Promise<DeliveryRateRecord | null>;

  listRates(
    versionId: string,
    originZoneCode: string
  ): Promise<DeliveryRateRecord[]>;
}

export interface DeliveryZoneSummary {
  code: string;
  name: string;
}

export interface DeliveryQuoteDetails {
  amount: number;
  currency: string;
  rateVersion: number;
  originZoneCode: string;
}

export interface DeliveryQuoteSuccess {
  status: "COVERED";
  covered: true;
  zone: DeliveryZoneSummary;
  delivery: DeliveryQuoteDetails;
}

export type DeliveryQuoteFailureStatus =
  | "OUTSIDE_COVERAGE"
  | "AMBIGUOUS_ZONE"
  | "ZONE_INACTIVE"
  | "ZONE_UNVERIFIED"
  | "ORIGIN_UNAVAILABLE"
  | "NO_ACTIVE_RATE_VERSION"
  | "AMBIGUOUS_RATE_VERSION"
  | "RATE_NOT_FOUND";

export interface DeliveryQuoteFailure {
  status: DeliveryQuoteFailureStatus;
  covered: false;
  zone?: DeliveryZoneSummary;
  zones?: DeliveryZoneSummary[];
}

export type DeliveryQuoteResult =
  | DeliveryQuoteSuccess
  | DeliveryQuoteFailure;

export interface DeliveryServiceOptions {
  originZoneCode?: string;
  clock?: () => Date;
}
