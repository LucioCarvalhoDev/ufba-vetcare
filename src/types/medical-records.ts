export type MedicalRecordType =
  | "evolution"
  | "diagnosis"
  | "vaccination"
  | "prescription"
  | "exam";

export type MedicalRecord = {
  id: string;
  animalId: string;
  animalName: string;
  veterinarianId: string;
  veterinarianName: string;
  appointmentId: string | null;
  type: MedicalRecordType;
  title: string;
  description: string;
  attendedAt: string;
  createdAt: string;
};

export type MedicalRecordInput = {
  veterinarianId?: string;
  appointmentId?: string | null;
  type: MedicalRecordType;
  title: string;
  description: string;
  attendedAt: string;
};
