package com.utp.clinitech.dto.auth;

import java.time.LocalDate; // Usado para registrar y validar la fecha de nacimiento del paciente.
import jakarta.validation.constraints.Email; // Usado para validar el formato de correo electrónico.
import jakarta.validation.constraints.NotBlank; // Usado para requerir que los campos de texto no estén vacíos.
import jakarta.validation.constraints.NotNull; // Usado para asegurar la presencia de la fecha de nacimiento.
import jakarta.validation.constraints.Past; // Usado para asegurar que la fecha de nacimiento corresponda al pasado.
import jakarta.validation.constraints.Pattern; // Usado para validar el formato exacto de DNI (8 dígitos) y teléfono (9 dígitos).
import jakarta.validation.constraints.Size; // Usado para delimitar las longitudes de texto permitidas.

// DTO con validaciones estrictas para el registro público de nuevos pacientes y creación de su cuenta de usuario.
public record RegistroPacienteRequest(
    @NotBlank(message = "El nombre de usuario es obligatorio") @Size(min = 4, max = 50, message = "El nombre de usuario debe tener entre 4 y 50 caracteres") String username,
    @NotBlank(message = "La contraseña es obligatoria") @Size(min = 8, max = 128, message = "La contraseña debe tener entre 8 y 128 caracteres") @Pattern(regexp = "^(?=.*[a-z])(?=.*[A-Z])(?=.*\\d).*$", message = "La contraseña debe contener al menos una letra mayúscula, una minúscula y un número") String password,
    @NotBlank(message = "El DNI es obligatorio") @Pattern(regexp = "^\\d{8}$", message = "El DNI debe tener 8 dígitos numéricos") String dni,
    @NotBlank(message = "Los nombres son obligatorios") @Size(min = 2, max = 100, message = "Los nombres deben tener entre 2 y 100 caracteres") String nombres,
    @NotBlank(message = "Los apellidos son obligatorios") @Size(min = 2, max = 100, message = "Los apellidos deben tener entre 2 y 100 caracteres") String apellidos,
    @NotNull(message = "La fecha de nacimiento es obligatoria") @Past(message = "La fecha de nacimiento debe ser en el pasado") LocalDate fechaNacimiento,
    @NotBlank(message = "El teléfono es obligatorio") @Pattern(regexp = "^\\d{9}$", message = "El teléfono debe tener 9 dígitos") String telefono,
    @NotBlank(message = "El correo electrónico es obligatorio") @Email(message = "Ingresa un correo electrónico válido") @Size(max = 100, message = "El correo electrónico no puede exceder 100 caracteres") String correo,
    @Size(max = 255, message = "La dirección no puede exceder 255 caracteres") String direccion,
    @Size(max = 500, message = "Las alergias no pueden exceder 500 caracteres") String alergias,
    @Size(max = 1000, message = "El historial médico no puede exceder 1000 caracteres") String historialMedico) {
}
