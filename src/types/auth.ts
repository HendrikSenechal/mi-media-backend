export interface JwtPayload {
  sub: number;
  email: string;
  roles: string[];
}

export interface Session {
  // 0 for the content planner (the service key), which is no account
  id: number;
  email: string;
  roles: string[];
  planner?: boolean;
}
