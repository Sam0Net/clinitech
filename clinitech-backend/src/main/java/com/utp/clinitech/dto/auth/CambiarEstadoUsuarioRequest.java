package com.utp.clinitech.dto.auth;

import jakarta.validation.constraints.NotNull;

// DTO para habilitar o inhabilitar el acceso de una cuenta de usuario.
public record CambiarEstadoUsuarioRequest(
    @NotNull(message = "El estado activo es obligatorio") Boolean activo) {
}
