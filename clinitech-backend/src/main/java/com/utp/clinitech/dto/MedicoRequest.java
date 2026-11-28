package com.utp.clinitech.dto;

import jakarta.validation.constraints.Email; // Usado para validar el formato del correo electrónico del médico.
import jakarta.validation.constraints.NotBlank; // Usado para asegurar que los datos obligatorios no estén en blanco.
import jakarta.validation.constraints.NotNull; // Usado para validar que la especialidad médica asignada sea requerida.
import jakarta.validation.constraints.Pattern; // Usado para validar el formato de número CMP y número telefónico.
import jakarta.validation.constraints.Size; // Usado para limitar el tamaño de caracteres de nombres y horarios.

// DTO para recibir los datos de alta o modificación de un profesional médico.
public record MedicoRequest(
    @NotBlank(message = "Los nombres son obligatorios") @Size(min = 2, max = 100, message = "Los nombres deben tener entre 2 y 100 caracteres") String nombres,
    @NotBlank(message = "Los apellidos son obligatorios") @Size(min = 2, max = 100, message = "Los apellidos deben tener entre 2 y 100 caracteres") String apellidos,
    @NotBlank(message = "El número CMP es obligatorio") @Pattern(regexp = "[A-Za-z0-9-]{5,10}", message = "El CMP debe tener entre 5 y 10 caracteres alfanuméricos") String cmp,
    @NotNull(message = "Debes seleccionar una especialidad médica") Long especialidadId,
    @NotBlank(message = "El teléfono es obligatorio") @Pattern(regexp = "\\d{9}", message = "El teléfono debe tener exactamente 9 dígitos numéricos") String telefono,
    @NotBlank(message = "El correo electrónico es obligatorio") @Email(message = "Ingresa un correo electrónico válido") @Size(max = 100, message = "El correo electrónico no puede exceder 100 caracteres") String correo,
    @NotBlank(message = "El horario de atención es obligatorio") @Size(max = 100, message = "El horario de atención no puede exceder 100 caracteres") String horarioAtencion) {
}
