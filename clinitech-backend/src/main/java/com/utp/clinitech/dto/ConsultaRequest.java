package com.utp.clinitech.dto;

import jakarta.validation.constraints.NotBlank; // Usado para validar que el diagnóstico y tratamiento contengan texto explicativo.
import jakarta.validation.constraints.NotNull; // Usado para validar la obligatoriedad del identificador de la cita asociada.
import jakarta.validation.constraints.Size; // Usado para delimitar la cantidad máxima de caracteres de los textos clínicos.

// DTO para recibir el registro de la atención médica, diagnóstico y tratamiento prescrito.
public record ConsultaRequest(
    @NotNull(message = "El identificador de la cita es obligatorio") Long citaId,
    @NotBlank(message = "El diagnóstico clínico es obligatorio") @Size(max = 1000, message = "El diagnóstico no puede exceder 1000 caracteres") String diagnostico,
    @NotBlank(message = "El tratamiento y receta son obligatorios") @Size(max = 1000, message = "El tratamiento no puede exceder 1000 caracteres") String tratamiento,
    @Size(max = 500, message = "Las observaciones no pueden exceder 500 caracteres") String observaciones) {
}
