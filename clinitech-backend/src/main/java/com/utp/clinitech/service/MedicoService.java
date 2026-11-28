package com.utp.clinitech.service;

import java.util.List; // Usado para manejar colecciones de médicos por especialidad.
import org.springframework.data.domain.PageRequest; // Usado para estructurar solicitudes de página con ordenamiento.
import org.springframework.data.domain.Sort; // Usado para indicar ordenamiento por apellidos.
import org.springframework.http.HttpStatus; // Usado para devolver códigos de estado en errores de negocio.
import org.springframework.stereotype.Service; // Usado para marcar la clase como servicio de Spring.
import org.springframework.transaction.annotation.Transactional; // Usado para delimitar transacciones de base de datos.
import com.utp.clinitech.dao.MedicoDAO; // Usado para ejecutar consultas y operaciones de persistencia sobre médicos.
import com.utp.clinitech.dto.MedicoRequest; // Usado para recibir datos de registro o edición del médico.
import com.utp.clinitech.dto.MedicoResponse; // Usado para devolver los datos de los médicos al cliente.
import com.utp.clinitech.dto.PageResponse; // Usado para encapsular listados paginados de médicos.
import com.utp.clinitech.exception.ApiException; // Usado para lanzar excepción si el médico no es encontrado.
import com.utp.clinitech.model.Medico; // Usado para representar y manipular la entidad Medico.
import com.utp.clinitech.model.Usuario;
import com.utp.clinitech.model.enums.ModuloAuditoria;
import com.utp.clinitech.model.enums.ResultadoAuditoria;
import com.utp.clinitech.model.enums.RolUsuario; // Usado para validar permisos exclusivos de ADMINISTRADOR.

// Servicio de negocio para la gestión del personal médico del hospital.
@Service
@Transactional(readOnly = true)
public class MedicoService {
  private final MedicoDAO medicos;
  private final EspecialidadService especialidades;
  private final CurrentUserService currentUser;
  private final AuditoriaService auditoria;

  public MedicoService(MedicoDAO medicos, EspecialidadService especialidades, CurrentUserService currentUser, AuditoriaService auditoria) {
    this.medicos = medicos;
    this.especialidades = especialidades;
    this.currentUser = currentUser;
    this.auditoria = auditoria;
  }

  // Retorna la lista de médicos activos pertenecientes a una especialidad médica específica.
  public List<MedicoResponse> porEspecialidad(Long especialidadId) {
    currentUser.required();
    return medicos.findByActivoTrueAndEspecialidadIdOrderByApellidosAsc(especialidadId).stream().map(ApiMapper::medico)
        .toList();
  }

  // Listado paginado de médicos activos con soporte para búsqueda por nombres, apellidos o CMP.
  public PageResponse<MedicoResponse> listar(String q, int page, int size) {
    currentUser.required();
    int paginaSegura = Math.max(0, page);
    int tamanioSeguro = Math.min(Math.max(1, size), 100);
    return PageResponse.from(medicos
        .buscarActivos(q == null ? "" : q.trim(), PageRequest.of(paginaSegura, tamanioSeguro, Sort.by("apellidos")))
        .map(ApiMapper::medico));
  }

  // Registra un nuevo médico y lo vincula con su especialidad correspondiente.
  @Transactional
  public MedicoResponse crear(MedicoRequest request) {
    Usuario actor = currentUser.required();
    currentUser.requireRole(actor, RolUsuario.ADMIN);
    String cmp = request.cmp().trim().toUpperCase();
    String correo = request.correo().trim().toLowerCase();
    if (medicos.existsByCmpIgnoreCase(cmp)) {
      throw new ApiException(HttpStatus.CONFLICT, "El número de colegiatura (CMP) ya está registrado");
    }
    if (medicos.existsByCorreoIgnoreCase(correo)) {
      throw new ApiException(HttpStatus.CONFLICT, "El correo electrónico ya está registrado para otro médico");
    }
    Medico medico = new Medico();
    medico.actualizar(request.nombres().trim(), request.apellidos().trim(), cmp,
        especialidades.entidad(request.especialidadId()), request.telefono().trim(), correo,
        request.horarioAtencion().trim());
    Medico guardado = medicos.save(medico);
    auditoria.registrar(actor, ModuloAuditoria.MEDICOS, "CREAR_MEDICO", "Medico", guardado.getId(),
        ResultadoAuditoria.EXITO,
        "Médico registrado: " + guardado.nombreCompleto() + " (CMP " + guardado.getCmp() + ")");
    return ApiMapper.medico(guardado);
  }

  // Actualiza los datos profesionales y de contacto de un médico.
  @Transactional
  public MedicoResponse actualizar(Long id, MedicoRequest request) {
    Usuario actor = currentUser.required();
    currentUser.requireRole(actor, RolUsuario.ADMIN);
    Medico medico = entidad(id);
    String cmp = request.cmp().trim().toUpperCase();
    String correo = request.correo().trim().toLowerCase();
    if (!medico.getCmp().equalsIgnoreCase(cmp)
        && medicos.findByCmpIgnoreCase(cmp).filter(m -> !m.getId().equals(id)).isPresent()) {
      throw new ApiException(HttpStatus.CONFLICT, "El número de colegiatura (CMP) ya está registrado");
    }
    if (!medico.getCorreo().equalsIgnoreCase(correo)
        && medicos.findByCorreoIgnoreCase(correo).filter(m -> !m.getId().equals(id)).isPresent()) {
      throw new ApiException(HttpStatus.CONFLICT, "El correo electrónico ya está registrado para otro médico");
    }
    medico.actualizar(request.nombres().trim(), request.apellidos().trim(), cmp,
        especialidades.entidad(request.especialidadId()), request.telefono().trim(), correo,
        request.horarioAtencion().trim());
    auditoria.registrar(actor, ModuloAuditoria.MEDICOS, "ACTUALIZAR_MEDICO", "Medico", medico.getId(),
        ResultadoAuditoria.EXITO,
        "Médico actualizado: " + medico.nombreCompleto() + " (CMP " + medico.getCmp() + ")");
    return ApiMapper.medico(medico);
  }

  // Desactiva lógicamente a un médico en el sistema.
  @Transactional
  public void desactivar(Long id) {
    Usuario actor = currentUser.required();
    currentUser.requireRole(actor, RolUsuario.ADMIN);
    Medico medico = entidad(id);
    medico.cambiarEstado(false);
    auditoria.registrar(actor, ModuloAuditoria.MEDICOS, "DESACTIVAR_MEDICO", "Medico", medico.getId(),
        ResultadoAuditoria.EXITO,
        "Médico desactivado: " + medico.nombreCompleto() + " (CMP " + medico.getCmp() + ")");
  }

  // Recupera la entidad Medico activa por ID o lanza 404 NOT_FOUND.
  public Medico entidad(Long id) {
    return medicos.findById(id).filter(m -> m.isActivo())
        .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Médico no encontrado"));
  }
}
