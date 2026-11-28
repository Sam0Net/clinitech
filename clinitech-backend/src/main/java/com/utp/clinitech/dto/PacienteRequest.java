package com.utp.clinitech.dto;

import java.time.LocalDate; // Usado para tipar la fecha de nacimiento del paciente.
import jakarta.validation.constraints.Email; // Usado para validar la estructura del correo electrónico.
import jakarta.validation.constraints.NotBlank; // Usado para validar que nombres, apellidos y DNI no estén en blanco.
import jakarta.validation.constraints.NotNull; // Usado para asegurar la obligatoriedad de la fecha de nacimiento.
import jakarta.validation.constraints.Past; // Usado para asegurar que la fecha de nacimiento sea histórica.
import jakarta.validation.constraints.Pattern; // Usado para validar el formato exacto de DNI (8 dígitos) y teléfono (9 dígitos).
import jakarta.validation.constraints.Size; // Usado para delimitar la cantidad máxima de caracteres permitidos.

// DTO para el registro administrativo y actualización de la ficha de datos de un paciente.
public record PacienteRequest(
    @NotBlank(message = "El DNI es obligatorio") @Pattern(regexp = "\\d{8}", message = "El DNI debe tener exactamente 8 dígitos numéricos") String dni,
    @NotBlank(message = "Los nombres son obligatorios") @Size(min = 2, max = 100, message = "Los nombres deben tener entre 2 y 100 caracteres") String nombres,
    @NotBlank(message = "Los apellidos son obligatorios") @Size(min = 2, max = 100, message = "Los apellidos deben tener entre 2 y 100 caracteres") String apellidos,
    @NotNull(message = "La fecha de nacimiento es obligatoria") @Past(message = "La fecha de nacimiento debe ser anterior a hoy") LocalDate fechaNacimiento,
    @NotBlank(message = "El teléfono es obligatorio") @Pattern(regexp = "\\d{9}", message = "El teléfono debe tener exactamente 9 dígitos numéricos") String telefono,
    @NotBlank(message = "El correo electrónico es obligatorio") @Email(message = "Ingresa un correo electrónico válido") @Size(max = 100, message = "El correo electrónico no puede exceder 100 caracteres") String correo,
    @Size(max = 255, message = "La dirección no puede exceder 255 caracteres") String direccion,
    @Size(max = 500, message = "Las alergias no pueden exceder 500 caracteres") String alergias,
    @Size(max = 1000, message = "El historial médico no puede exceder 1000 caracteres") String historialMedico) {
}
