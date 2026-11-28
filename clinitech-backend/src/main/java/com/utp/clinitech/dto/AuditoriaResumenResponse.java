package com.utp.clinitech.dto;

import java.time.LocalDate;
import java.util.List;
import com.utp.clinitech.model.enums.ModuloAuditoria;

public record AuditoriaResumenResponse(
    LocalDate desde,
    LocalDate hasta,
    long totalEventos,
    long eventosExito,
    long eventosFallo,
    long loginsFallidos,
    long usuariosActivos,
    int eventosEnMemoria,
    int capacidadMemoria,
    List<ModuloConteo> porModulo) {

  public record ModuloConteo(ModuloAuditoria modulo, long total) {
  }
}
