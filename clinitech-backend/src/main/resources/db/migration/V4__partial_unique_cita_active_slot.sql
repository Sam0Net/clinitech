-- Permite reutilizar horarios de citas canceladas manteniendo unicidad estricta sobre citas activas
ALTER TABLE citas DROP CONSTRAINT IF EXISTS uk_cita_medico_fecha;

CREATE UNIQUE INDEX IF NOT EXISTS uk_cita_medico_fecha_activa
    ON citas (medico_id, fecha_hora)
    WHERE estado <> 'CANCELADA';
