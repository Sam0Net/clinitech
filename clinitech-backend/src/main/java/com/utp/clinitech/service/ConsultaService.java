package com.utp.clinitech.service;

import java.util.List; // Usado para retornar listas de consultas que conforman el historial médico.
import org.springframework.http.HttpStatus; // Usado para especificar códigos HTTP de error controlado.
import org.springframework.stereotype.Service; // Usado para marcar la clase como servicio de lógica de negocio.
import org.springframework.transaction.annotation.Transactional; // Usado para ejecutar las operaciones dentro de transacciones de base de datos.
import com.utp.clinitech.dao.CitaDAO; // Usado para consultar y actualizar el estado de la cita atendida.
import com.utp.clinitech.dao.ConsultaDAO; // Usado para comprobar existencia y guardar la consulta médica.
import com.utp.clinitech.dto.ConsultaRequest; // Usado para recibir el diagnóstico, tratamiento y notas.
import com.utp.clinitech.dto.ConsultaResponse; // Usado para enviar la consulta médica registrada al cliente.
import com.utp.clinitech.exception.ApiException; // Usado para lanzar errores de negocio (ej. cita ya atendida o no encontrada).
import com.utp.clinitech.model.Cita; // Usado para verificar y enlazar la cita con la consulta generada.
import com.utp.clinitech.model.Consulta; // Usado para instanciar la entidad Consulta.
import com.utp.clinitech.model.Usuario; // Usado para verificar los permisos del usuario en sesión.
import com.utp.clinitech.model.enums.EstadoCita; // Usado para cambiar el estado de la cita a ATENDIDA.
import com.utp.clinitech.model.enums.ModuloAuditoria;
import com.utp.clinitech.model.enums.ResultadoAuditoria;
import com.utp.clinitech.model.enums.RolUsuario; // Usado para validar que solo médicos puedan registrar consultas.

// Servicio de negocio para la atención médica de citas y consulta de historias clínicas.
@Service
@Transactional(readOnly = true)
public class ConsultaService {
  private final ConsultaDAO consultas;
  private final CitaDAO citas;
  private final CurrentUserService currentUser;
  private final AuditoriaService auditoria;

  public ConsultaService(ConsultaDAO consultas, CitaDAO citas, CurrentUserService currentUser, AuditoriaService auditoria) {
    this.consultas = consultas;
    this.citas = citas;
    this.currentUser = currentUser;
    this.auditoria = auditoria;
  }

  // Registra la atención médica, receta y diagnóstico, cambiando el estado de la
  // cita a ATENDIDA.
  @Transactional
  public ConsultaResponse registrar(ConsultaRequest request) {
    Usuario actor = currentUser.required();
    currentUser.requireRole(actor, RolUsuario.MEDICO);
    if (actor.getMedico() == null)
      throw new ApiException(HttpStatus.FORBIDDEN, "La cuenta no está vinculada a un médico");
    Cita cita = citas.findById(request.citaId())
        .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Cita no encontrada"));
    if (!cita.getMedico().getId().equals(actor.getMedico().getId()))
      throw new ApiException(HttpStatus.FORBIDDEN, "No puedes registrar una consulta para otra cita");
    if (consultas.existsByCitaId(cita.getId()))
      throw new ApiException(HttpStatus.CONFLICT, "La cita ya tiene una consulta registrada");
    if (cita.getEstado() == EstadoCita.CANCELADA)
      throw new ApiException(HttpStatus.CONFLICT, "No se puede atender una cita cancelada");
    cita.cambiarEstado(EstadoCita.ATENDIDA); // Actualiza el estado de la cita.
    Consulta guardada = consultas
        .save(new Consulta(cita, request.diagnostico().trim(), request.tratamiento().trim(), request.observaciones()));
    auditoria.registrar(actor, ModuloAuditoria.CONSULTAS, "REGISTRAR_CONSULTA", "Consulta", guardada.getId(),
        ResultadoAuditoria.EXITO,
        "Atención registrada para cita #" + cita.getId() + " del paciente " + cita.getPaciente().nombreCompleto());
    return ApiMapper.consulta(guardada);
  }

  // Obtiene el historial clínico de un paciente asegurando que solo el paciente titular o el personal asistencial y administrativo (ADMIN, MEDICO, RECEPCIONISTA) puedan verlo.
  public List<ConsultaResponse> historial(Long pacienteId) {
    Usuario actor = currentUser.required();
    boolean own = actor.getRol() == RolUsuario.PACIENTE && actor.getPaciente() != null
        && actor.getPaciente().getId().equals(pacienteId);
    boolean isStaff = actor.getRol() == RolUsuario.ADMIN
        || actor.getRol() == RolUsuario.MEDICO
        || actor.getRol() == RolUsuario.RECEPCIONISTA;
    if (!own && !isStaff)
      throw new ApiException(HttpStatus.FORBIDDEN, "No puedes acceder a este historial");
    return consultas.findByCitaPacienteIdOrderByFechaAtencionDesc(pacienteId).stream().map(ApiMapper::consulta)
        .toList();
  }
}
