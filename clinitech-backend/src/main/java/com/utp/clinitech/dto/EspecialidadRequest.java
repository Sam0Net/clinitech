package com.utp.clinitech.dto;

import jakarta.validation.constraints.NotBlank; // Usado para asegurar que el nombre de la especialidad no sea vacío.
import jakarta.validation.constraints.Size; // Usado para delimitar la longitud máxima del nombre y descripción.

// DTO para la creación y edición de especialidades médicas en el catálogo de la clínica.
public record EspecialidadRequest(
    @NotBlank(message = "El nombre de la especialidad es obligatorio") @Size(max = 100, message = "El nombre no puede exceder 100 caracteres") String nombre,
    @Size(max = 255, message = "La descripción no puede exceder 255 caracteres") String descripcion) {
}
