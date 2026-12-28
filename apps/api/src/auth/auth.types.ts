export interface JwtPayload {
  sub: string;
  username: string;
  fullName: string;
  roles: string[];
}

export interface AuthenticatedUser extends JwtPayload {}

export interface AuthenticatedRequest {
  user: AuthenticatedUser;
}
