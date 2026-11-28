package com.utp.clinitech.service;

import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.context.request.RequestAttributes;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;
import com.utp.clinitech.dao.AuditoriaDAO;
import com.utp.clinitech.dto.AuditoriaEventoResponse;
import com.utp.clinitech.dto.AuditoriaResumenResponse;
import com.utp.clinitech.dto.PageResponse;
import com.utp.clinitech.exception.ApiException;
import com.utp.clinitech.model.AuditoriaEvento;
import com.utp.clinitech.model.Usuario;
import com.utp.clinitech.model.enums.ModuloAuditoria;
import com.utp.clinitech.model.enums.ResultadoAuditoria;
import com.utp.clinitech.model.enums.RolUsuario;
import com.utp.clinitech.util.BitacoraAuditoriaLista;
import jakarta.persistence.criteria.Predicate;
import jakarta.servlet.http.HttpServletRequest;

@Service
@Transactional(readOnly = true)
public class AuditoriaService {

  private static final Logger log = LoggerFactory.getLogger(AuditoriaService.class);
  private static final ZoneId CLINIC_ZONE = ZoneId.of("America/Lima");
  private static final int MAX_EXPORT_ROWS = 5000;
  private static final DateTimeFormatter CSV_DATE_FORMAT = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss");
  private static final Sort DEFAULT_SORT = Sort.by(Sort.Order.desc("fechaHora"), Sort.Order.desc("id"));

  private final AuditoriaDAO auditoriaDAO;
  private final CurrentUserService currentUser;
  private final BitacoraAuditoriaLista bitacora = new BitacoraAuditoriaLista();

  public AuditoriaService(AuditoriaDAO auditoriaDAO, CurrentUserService currentUser) {
    this.auditoriaDAO = auditoriaDAO;
    this.currentUser = currentUser;
  }

  // Precarga en la Lista Doblemente Enlazada los últimos 500 eventos al iniciar la aplicación.
  @EventListener(ApplicationReadyEvent.class)
  public void cargarBitacoraInicial() {
    bitacora.limpiar();
    Page<AuditoriaEvento> iniciales = auditoriaDAO.findAll(
        PageRequest.of(0, bitacora.capacidadMaxima(), DEFAULT_SORT));
    for (AuditoriaEvento evento : iniciales.getContent()) {
      bitacora.agregarAlFinal(evento);
    }
  }

  // Registra un evento ejecutado por un usuario autenticado en una transacción independiente.
  @Transactional(propagation = Propagation.REQUIRES_NEW)
  public void registrar(
      Usuario actor,
      ModuloAuditoria modulo,
      String accion,
      String entidad,
      Object entidadId,
      ResultadoAuditoria resultado,
      String detalle) {
    Long usuarioId = actor != null ? actor.getId() : null;
    String username = actor != null ? actor.getUsername() : "sistema";
    String rol = (actor != null && actor.getRol() != null) ? actor.getRol().name() : "SISTEMA";
    persistirEvento(usuarioId, username, rol, modulo, accion, entidad, entidadId, resultado, detalle);
  }

  // Registra un evento donde no existe sesión previa (ej. LOGIN_FALLIDO o registro público).
  @Transactional(propagation = Propagation.REQUIRES_NEW)
  public void registrarAnonimo(
      Long usuarioId,
      String username,
      String rol,
      ModuloAuditoria modulo,
      String accion,
      String entidad,
      Object entidadId,
      ResultadoAuditoria resultado,
      String detalle) {
    persistirEvento(usuarioId, username, rol, modulo, accion, entidad, entidadId, resultado, detalle);
  }

  // Consulta paginada con filtros combinables en PostgreSQL (exclusivo para ADMIN).
  public PageResponse<AuditoriaEventoResponse> listar(
      ModuloAuditoria modulo,
      ResultadoAuditoria resultado,
      LocalDate desde,
      LocalDate hasta,
      String q,
      int page,
      int size) {
    currentUser.requireRole(currentUser.required(), RolUsuario.ADMIN);
    validarRangoFechasOpcional(desde, hasta);
    int paginaSegura = Math.max(0, page);
    int tamanioSeguro = Math.min(Math.max(1, size), 100);
    Specification<AuditoriaEvento> spec = construirEspecificacion(modulo, resultado, desde, hasta, q);
    Page<AuditoriaEvento> resultadoPage = auditoriaDAO.findAll(spec, PageRequest.of(paginaSegura, tamanioSeguro, DEFAULT_SORT));
    return PageResponse.from(resultadoPage.map(AuditoriaEventoResponse::from));
  }

  // Consulta directa en memoria O(k) desde la Lista Doblemente Enlazada (exclusivo para ADMIN).
  public List<AuditoriaEventoResponse> recientes(ModuloAuditoria modulo, ResultadoAuditoria resultado, int limite) {
    currentUser.requireRole(currentUser.required(), RolUsuario.ADMIN);
    int limiteSeguro = Math.min(Math.max(1, limite), bitacora.capacidadMaxima());
    List<AuditoriaEvento> eventos = (modulo == null && resultado == null)
        ? bitacora.ultimos(limiteSeguro)
        : bitacora.filtrarRecientes(modulo, resultado, limiteSeguro);
    return eventos.stream().map(AuditoriaEventoResponse::from).toList();
  }

  // Genera KPIs de auditoría para un periodo de fechas (por defecto últimos 30 días, exclusivo ADMIN).
  public AuditoriaResumenResponse resumen(LocalDate desde, LocalDate hasta) {
    currentUser.requireRole(currentUser.required(), RolUsuario.ADMIN);
    LocalDate hastaEfectivo = hasta != null ? hasta : LocalDate.now(CLINIC_ZONE);
    LocalDate desdeEfectivo = desde != null ? desde : hastaEfectivo.minusDays(29);
    validarRangoFechasObligatorio(desdeEfectivo, hastaEfectivo);

    OffsetDateTime inicio = desdeEfectivo.atStartOfDay(CLINIC_ZONE).toOffsetDateTime();
    OffsetDateTime fin = hastaEfectivo.plusDays(1).atStartOfDay(CLINIC_ZONE).toOffsetDateTime();

    Object[] raw = auditoriaDAO.obtenerMetricasPeriodo(inicio, fin);
    Object[] metricas = (raw != null && raw.length == 1 && raw[0] instanceof Object[] nested) ? nested : raw;
    long total = metricas != null && metricas.length > 0 && metricas[0] instanceof Number n ? n.longValue() : 0L;
    long exito = metricas != null && metricas.length > 1 && metricas[1] instanceof Number n ? n.longValue() : 0L;
    long fallo = metricas != null && metricas.length > 2 && metricas[2] instanceof Number n ? n.longValue() : 0L;
    long loginsFallidos = metricas != null && metricas.length > 3 && metricas[3] instanceof Number n ? n.longValue() : 0L;
    long usuariosActivos = metricas != null && metricas.length > 4 && metricas[4] instanceof Number n ? n.longValue() : 0L;

    List<AuditoriaResumenResponse.ModuloConteo> porModulo = auditoriaDAO.contarPorModulo(inicio, fin).stream()
        .map(row -> new AuditoriaResumenResponse.ModuloConteo((ModuloAuditoria) row[0], ((Number) row[1]).longValue()))
        .toList();

    return new AuditoriaResumenResponse(
        desdeEfectivo,
        hastaEfectivo,
        total,
        exito,
        fallo,
        loginsFallidos,
        usuariosActivos,
        bitacora.tamanio(),
        bitacora.capacidadMaxima(),
        porModulo);
  }

  // Exporta los eventos filtrados a CSV UTF-8 (con BOM y protección contra CSV injection, exclusivo ADMIN).
  public byte[] exportarCsv(
      ModuloAuditoria modulo,
      ResultadoAuditoria resultado,
      LocalDate desde,
      LocalDate hasta,
      String q) {
    currentUser.requireRole(currentUser.required(), RolUsuario.ADMIN);
    validarRangoFechasOpcional(desde, hasta);
    Specification<AuditoriaEvento> spec = construirEspecificacion(modulo, resultado, desde, hasta, q);
    List<AuditoriaEvento> eventos = auditoriaDAO
        .findAll(spec, PageRequest.of(0, MAX_EXPORT_ROWS, DEFAULT_SORT))
        .getContent();

    StringBuilder csv = new StringBuilder("\uFEFF");
    csv.append("ID,FechaHora,Usuario,Rol,Modulo,Accion,Entidad,EntidadID,Resultado,Detalle,IP\n");
    for (AuditoriaEvento e : eventos) {
      String fechaLocal = e.getFechaHora() == null
          ? ""
          : e.getFechaHora().atZoneSameInstant(CLINIC_ZONE).format(CSV_DATE_FORMAT);
      csv.append(escaparCsv(e.getId() == null ? "" : e.getId().toString())).append(',')
          .append(escaparCsv(fechaLocal)).append(',')
          .append(escaparCsv(e.getUsuarioUsername())).append(',')
          .append(escaparCsv(e.getUsuarioRol())).append(',')
          .append(escaparCsv(e.getModulo() == null ? "" : e.getModulo().name())).append(',')
          .append(escaparCsv(e.getAccion())).append(',')
          .append(escaparCsv(e.getEntidad())).append(',')
          .append(escaparCsv(e.getEntidadId())).append(',')
          .append(escaparCsv(e.getResultado() == null ? "" : e.getResultado().name())).append(',')
          .append(escaparCsv(e.getDetalle())).append(',')
          .append(escaparCsv(e.getIpOrigen())).append('\n');
    }
    return csv.toString().getBytes(StandardCharsets.UTF_8);
  }

  // Sanitiza celdas CSV contra inyección de fórmulas en hojas de cálculo y aplica comillas RFC 4180.
  static String escaparCsv(String raw) {
    if (raw == null) {
      return "";
    }
    String limpio = raw.replace("\r", " ").replace("\n", " ");
    if (!limpio.isEmpty()) {
      char first = limpio.charAt(0);
      if (first == '=' || first == '+' || first == '-' || first == '@' || first == '\t') {
        limpio = "'" + limpio;
      }
    }
    if (limpio.contains(",") || limpio.contains("\"") || limpio.contains("'")) {
      return "\"" + limpio.replace("\"", "\"\"") + "\"";
    }
    return limpio;
  }

  private void persistirEvento(
      Long usuarioId,
      String username,
      String rol,
      ModuloAuditoria modulo,
      String accion,
      String entidad,
      Object entidadId,
      ResultadoAuditoria resultado,
      String detalle) {
    try {
      String idTexto = entidadId == null ? null : String.valueOf(entidadId);
      AuditoriaEvento evento = new AuditoriaEvento(
          usuarioId,
          username,
          rol,
          modulo,
          accion,
          entidad,
          idTexto,
          resultado,
          detalle,
          extraerIpOrigen());
      AuditoriaEvento guardado = auditoriaDAO.save(evento);
      TransactionCallbacks.afterCommit(() -> bitacora.agregarAlInicio(guardado));
    } catch (Exception ex) {
      log.warn("No se pudo registrar el evento de auditoría [{} / {}]: {}", modulo, accion, ex.getMessage());
    }
  }

  private String extraerIpOrigen() {
    RequestAttributes attrs = RequestContextHolder.getRequestAttributes();
    if (!(attrs instanceof ServletRequestAttributes servletAttrs)) {
      return "sistema";
    }
    HttpServletRequest request = servletAttrs.getRequest();
    String forwarded = request.getHeader("X-Forwarded-For");
    if (forwarded != null && !forwarded.isBlank()) {
      return forwarded.split(",")[0].trim();
    }
    String remote = request.getRemoteAddr();
    return (remote == null || remote.isBlank()) ? "desconocida" : remote;
  }

  private Specification<AuditoriaEvento> construirEspecificacion(
      ModuloAuditoria modulo,
      ResultadoAuditoria resultado,
      LocalDate desde,
      LocalDate hasta,
      String q) {
    return (root, query, cb) -> {
      List<Predicate> predicates = new ArrayList<>();
      if (modulo != null) {
        predicates.add(cb.equal(root.get("modulo"), modulo));
      }
      if (resultado != null) {
        predicates.add(cb.equal(root.get("resultado"), resultado));
      }
      if (desde != null) {
        OffsetDateTime inicio = desde.atStartOfDay(CLINIC_ZONE).toOffsetDateTime();
        predicates.add(cb.greaterThanOrEqualTo(root.get("fechaHora"), inicio));
      }
      if (hasta != null) {
        OffsetDateTime fin = hasta.plusDays(1).atStartOfDay(CLINIC_ZONE).toOffsetDateTime();
        predicates.add(cb.lessThan(root.get("fechaHora"), fin));
      }
      if (q != null && !q.isBlank()) {
        String pattern = "%" + q.trim().toLowerCase() + "%";
        predicates.add(cb.or(
            cb.like(cb.lower(root.get("usuarioUsername")), pattern),
            cb.like(cb.lower(root.get("accion")), pattern),
            cb.like(cb.lower(root.get("detalle")), pattern),
            cb.like(cb.lower(cb.coalesce(root.get("entidad"), "")), pattern),
            cb.like(cb.lower(cb.coalesce(root.get("entidadId"), "")), pattern),
            cb.like(cb.lower(cb.coalesce(root.get("ipOrigen"), "")), pattern)));
      }
      return cb.and(predicates.toArray(new Predicate[0]));
    };
  }

  private void validarRangoFechasOpcional(LocalDate desde, LocalDate hasta) {
    if (desde != null && hasta != null) {
      validarRangoFechasObligatorio(desde, hasta);
    }
  }

  private void validarRangoFechasObligatorio(LocalDate desde, LocalDate hasta) {
    if (hasta.isBefore(desde) || ChronoUnit.DAYS.between(desde, hasta) > 366) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "El rango de fechas es inválido o excede un año");
    }
  }
}
