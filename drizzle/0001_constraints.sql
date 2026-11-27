-- Reglas que Drizzle no expresa. Escritas a mano; ver docs/ESPECIFICACION.md (punto 3).

-- Necesaria para combinar "=" (uuid) con "&&" (rangos) en una misma restricción.
CREATE EXTENSION IF NOT EXISTS btree_gist;
--> statement-breakpoint

-- La base de datos misma impide dos citas activas solapadas en el mismo recurso.
-- Rango [inicio, fin): una cita que termina a las 10:00 y otra que empieza a las 10:00 NO chocan.
ALTER TABLE "appointments"
  ADD CONSTRAINT "no_double_booking"
  EXCLUDE USING gist (
    "resource_id" WITH =,
    tstzrange("starts_at", "ends_at", '[)') WITH &&
  )
  WHERE ("status" IN ('scheduled', 'confirmed'));
