/** The authenticated caller, decoded from the access token and attached to the request. */
export interface AuthUser {
  userId: string;
  /** The firm the login belongs to. Every query on firm data is limited to it. */
  businessId: string;
  sessionId: string;
}

/** JWT claims. Kept short because the token travels with every request. */
export interface AccessTokenPayload {
  sub: string;
  bid: string;
  sid: string;
  aud?: string;
}

/** A signed-in admin panel login. It belongs to no firm. */
export interface AuthAdmin {
  adminId: string;
  sessionId: string;
}

export interface AdminAccessTokenPayload {
  sub: string;
  sid: string;
}
