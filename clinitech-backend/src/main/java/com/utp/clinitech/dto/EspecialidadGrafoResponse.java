package com.utp.clinitech.dto;

import java.util.List;

public record EspecialidadGrafoResponse(
    List<EspecialidadResponse> nodos,
    List<Arista> aristas) {

  public record Arista(Long origenId, Long destinoId) {
  }
}
