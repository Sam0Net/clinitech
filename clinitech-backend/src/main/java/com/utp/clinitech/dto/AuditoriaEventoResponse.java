package com.utp.clinitech.dto;

import java.time.OffsetDateTime;
import com.utp.clinitech.model.AuditoriaEvento;
import com.utp.clinitech.model.enums.ModuloAuditoria;
import com.utp.clinitech.model.enums.ResultadoAuditoria;

public record AuditoriaEventoResponse(
    Long id,
    OffsetDateTime fechaHora,
    Long usuarioId,
    String usuarioUsername,
    String usuarioRol,
    ModuloAuditoria modulo,
    String accion,
    String entidad,
    String entidadId,
    ResultadoAuditoria resultado,
    String detalle,
    String ipOrigen) {

  public static AuditoriaEventoResponse from(AuditoriaEvento evento) {
    return new AuditoriaEventoResponse(
        evento.getId(),
        evento.getFechaHora(),
        evento.getUsuarioId(),
        evento.getUsuarioUsername(),
        evento.getUsuarioRol(),
        evento.getModulo(),
        evento.getAccion(),
        evento.getEntidad(),
        evento.getEntidadId(),
        evento.getResultado(),
        evento.getDetalle(),
        evento.getIpOrigen());
  }
}
