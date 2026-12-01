CREATE TABLE IF NOT EXISTS medical_records (
  id TEXT PRIMARY KEY,
  animal_id TEXT NOT NULL REFERENCES animals(id) ON DELETE RESTRICT,
  veterinarian_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  appointment_id TEXT REFERENCES appointments(id) ON DELETE SET NULL,
  type TEXT NOT NULL CHECK (
    type IN ('evolution', 'diagnosis', 'vaccination', 'prescription', 'exam')
  ),
  title TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 160),
  description TEXT NOT NULL CHECK (length(trim(description)) > 0),
  attended_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_medical_records_animal_attended
  ON medical_records(animal_id, attended_at DESC, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_medical_records_veterinarian
  ON medical_records(veterinarian_id, attended_at DESC);

CREATE INDEX IF NOT EXISTS idx_medical_records_appointment
  ON medical_records(appointment_id);
