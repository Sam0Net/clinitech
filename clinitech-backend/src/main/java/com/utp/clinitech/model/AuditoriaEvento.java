package com.utp.clinitech.model;

import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import com.utp.clinitech.model.enums.ModuloAuditoria;
import com.utp.clinitech.model.enums.ResultadoAuditoria;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.PrePersist;
import jakarta.persistence.Table;

@Entity
@Table(
    name = "auditoria_eventos",
    indexes = {
        @Index(name = "idx_auditoria_fecha_hora", columnList = "fecha_hora"),
        @Index(name = "idx_auditoria_modulo_fecha", columnList = "modulo, fecha_hora"),
        @Index(name = "idx_auditoria_usuario_fecha", columnList = "usuario_username, fecha_hora")
    })
public class AuditoriaEvento {

  @Id
  @GeneratedValue(strategy = GenerationType.IDENTITY)
  private Long id;

  @Column(name = "fecha_hora", nullable = false, updatable = false)
  private OffsetDateTime fechaHora;

  @Column(name = "usuario_id", updatable = false)
  private Long usuarioId;

  @Column(name = "usuario_username", nullable = false, updatable = false, length = 50)
  private String usuarioUsername;

  @Column(name = "usuario_rol", nullable = false, updatable = false, length = 20)
  private String usuarioRol;

  @Enumerated(EnumType.STRING)
  @Column(nullable = false, updatable = false, length = 30)
  private ModuloAuditoria modulo;

  @Column(nullable = false, updatable = false, length = 60)
  private String accion;

  @Column(updatable = false, length = 40)
  private String entidad;

  @Column(name = "entidad_id", updatable = false, length = 40)
  private String entidadId;

  @Enumerated(EnumType.STRING)
  @Column(nullable = false, updatable = false, length = 20)
  private ResultadoAuditoria resultado;

  @Column(nullable = false, updatable = false, length = 500)
  private String detalle;

  @Column(name = "ip_origen", updatable = false, length = 64)
  private String ipOrigen;

  protected AuditoriaEvento() {
  }

  public AuditoriaEvento(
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
    this.fechaHora = OffsetDateTime.now(ZoneOffset.UTC);
    this.usuarioId = usuarioId;
    this.usuarioUsername = limitar(valorSeguro(usuarioUsername, "anonimo"), 50);
    this.usuarioRol = limitar(valorSeguro(usuarioRol, "ANONIMO"), 20);
    this.modulo = modulo;
    this.accion = limitar(valorSeguro(accion, "ACCION_DESCONOCIDA"), 60);
    this.entidad = limitarNullable(entidad, 40);
    this.entidadId = limitarNullable(entidadId, 40);
    this.resultado = resultado != null ? resultado : ResultadoAuditoria.EXITO;
    this.detalle = limitar(valorSeguro(detalle, "Sin detalle"), 500);
    this.ipOrigen = limitarNullable(ipOrigen, 64);
  }

  @PrePersist
  void prePersist() {
    if (this.fechaHora == null) {
      this.fechaHora = OffsetDateTime.now(ZoneOffset.UTC);
    }
  }

  private static String valorSeguro(String value, String fallback) {
    return (value == null || value.isBlank()) ? fallback : value.trim();
  }

  private static String limitar(String value, int maxLen) {
    return value.length() <= maxLen ? value : value.substring(0, maxLen);
  }

  private static String limitarNullable(String value, int maxLen) {
    if (value == null || value.isBlank()) {
      return null;
    }
    String clean = value.trim();
    return clean.length() <= maxLen ? clean : clean.substring(0, maxLen);
  }

  public Long getId() {
    return id;
  }

  public OffsetDateTime getFechaHora() {
    return fechaHora;
  }

  public Long getUsuarioId() {
    return usuarioId;
  }

  public String getUsuarioUsername() {
    return usuarioUsername;
  }

  public String getUsuarioRol() {
    return usuarioRol;
  }

  public ModuloAuditoria getModulo() {
    return modulo;
  }

  public String getAccion() {
    return accion;
  }

  public String getEntidad() {
    return entidad;
  }

  public String getEntidadId() {
    return entidadId;
  }

  public ResultadoAuditoria getResultado() {
    return resultado;
  }

  public String getDetalle() {
    return detalle;
  }

  public String getIpOrigen() {
    return ipOrigen;
  }
}
