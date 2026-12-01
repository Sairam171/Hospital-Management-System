-- Partial unique index protecting against duplicate active doctor appointment slots
-- across concurrent requests and multiple application workers.
-- Cancelled appointments do not block slot reuse.
CREATE UNIQUE INDEX IF NOT EXISTS "unique_active_appointment_slot"
ON "appointments" ("doctorId", "appointmentDate", "timeSlot")
WHERE "status" <> 'CANCELLED';
