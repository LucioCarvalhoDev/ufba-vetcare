import type { AuthUser, Role } from "./auth";

export type Profile = {
  id: string;
  name: string;
  email: string;
  createdAt: string;
  roles: Role[];
  permissions: string[];
};

export type ProfileResponse = {
  profile: Profile;
  canEditEmail: boolean;
};

export type UpdateProfileInput = {
  name: string;
  email?: string;
};

export type UpdateProfileResponse = {
  profile: Profile;
  user: AuthUser;
};

export type ChangePasswordInput = {
  currentPassword: string;
  newPassword: string;
};
