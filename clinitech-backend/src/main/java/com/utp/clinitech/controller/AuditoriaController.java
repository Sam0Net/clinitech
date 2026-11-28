package com.utp.clinitech.controller;

import java.time.LocalDate;
import java.util.List;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import com.utp.clinitech.dto.AuditoriaEventoResponse;
import com.utp.clinitech.dto.AuditoriaResumenResponse;
import com.utp.clinitech.dto.PageResponse;
import com.utp.clinitech.model.enums.ModuloAuditoria;
import com.utp.clinitech.model.enums.ResultadoAuditoria;
import com.utp.clinitech.service.AuditoriaService;

// Controlador REST inmutable de solo lectura para la bitácora de auditoría (acceso exclusivo ADMIN).
@RestController
@RequestMapping("/api/auditoria")
public class AuditoriaController {

  private final AuditoriaService service;

  public AuditoriaController(AuditoriaService service) {
    this.service = service;
  }

  @GetMapping
  public PageResponse<AuditoriaEventoResponse> listar(
      @RequestParam(required = false) ModuloAuditoria modulo,
      @RequestParam(required = false) ResultadoAuditoria resultado,
      @RequestParam(required = false) LocalDate desde,
      @RequestParam(required = false) LocalDate hasta,
      @RequestParam(required = false) String q,
      @RequestParam(defaultValue = "0") int page,
      @RequestParam(defaultValue = "20") int size) {
    return service.listar(modulo, resultado, desde, hasta, q, page, size);
  }

  @GetMapping("/recientes")
  public List<AuditoriaEventoResponse> recientes(
      @RequestParam(required = false) ModuloAuditoria modulo,
      @RequestParam(required = false) ResultadoAuditoria resultado,
      @RequestParam(defaultValue = "50") int limite) {
    return service.recientes(modulo, resultado, limite);
  }

  @GetMapping("/resumen")
  public AuditoriaResumenResponse resumen(
      @RequestParam(required = false) LocalDate desde,
      @RequestParam(required = false) LocalDate hasta) {
    return service.resumen(desde, hasta);
  }

  @GetMapping("/exportar")
  public ResponseEntity<byte[]> exportar(
      @RequestParam(required = false) ModuloAuditoria modulo,
      @RequestParam(required = false) ResultadoAuditoria resultado,
      @RequestParam(required = false) LocalDate desde,
      @RequestParam(required = false) LocalDate hasta,
      @RequestParam(required = false) String q) {
    byte[] csv = service.exportarCsv(modulo, resultado, desde, hasta, q);
    HttpHeaders headers = new HttpHeaders();
    headers.setContentType(new MediaType("text", "csv", java.nio.charset.StandardCharsets.UTF_8));
    headers.setContentDisposition(ContentDisposition.attachment().filename("auditoria-clinitech.csv").build());
    return ResponseEntity.ok().headers(headers).body(csv);
  }
}
