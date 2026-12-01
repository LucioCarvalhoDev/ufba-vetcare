export type IncidentCategory = "system" | "access" | "data" | "other";
export type IncidentPriority = "low" | "medium" | "high";
export type IncidentStatus = "open" | "in_progress" | "resolved";

export type Incident = {
  id: string;
  title: string;
  description: string;
  category: IncidentCategory;
  priority: IncidentPriority;
  status: IncidentStatus;
  resolutionNote: string | null;
  createdBy: string | null;
  createdByName: string | null;
  createdByEmail: string | null;
  resolvedByName: string | null;
  createdAt: string;
  updatedAt: string;
  resolvedAt: string | null;
};

export type IncidentListResponse = {
  incidents: Incident[];
  canManage: boolean;
};

export type IncidentResponse = {
  incident: Incident;
};

export type CreateIncidentInput = {
  title: string;
  description: string;
  category: IncidentCategory;
  priority: IncidentPriority;
};

export type UpdateIncidentStatusInput = {
  status: IncidentStatus;
  resolutionNote?: string;
};
