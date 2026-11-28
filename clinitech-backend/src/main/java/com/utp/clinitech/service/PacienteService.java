package com.utp.clinitech.service;

import org.springframework.data.domain.Page; // Usado para la paginación de resultados.
import org.springframework.data.domain.PageRequest; // Usado para crear solicitudes de página con tamaño y número de página específicos.
import org.springframework.data.domain.Sort; // Usado para especificar el ordenamiento de los resultados.
import org.springframework.http.HttpStatus; // Usado para representar códigos de estado HTTP en las respuestas de la API.
import org.springframework.stereotype.Service; // Usado para marcar la clase como un servicio de Spring.
import org.springframework.transaction.annotation.Transactional; // Usado para manejar transacciones de base de datos.
import com.utp.clinitech.dao.CitaDAO; // Usado para acceder a los datos de las citas médicas.
import com.utp.clinitech.dao.PacienteDAO; // Usado para acceder a los datos de los pacientes.
import com.utp.clinitech.dto.PacienteRequest; // Usado para recibir datos de solicitud relacionados con pacientes.
import com.utp.clinitech.dto.PacienteResponse; // Usado para enviar datos de respuesta relacionados con pacientes.
import com.utp.clinitech.dto.PageResponse; // Usado para enviar respuestas paginadas de la API.
import com.utp.clinitech.exception.ApiException; // Usado para manejar excepciones específicas de la API.
import com.utp.clinitech.model.Paciente; // Usado para representar la entidad de paciente en la base de datos.
import com.utp.clinitech.model.Usuario; // Usado para representar la entidad de usuario en la base de datos.
import com.utp.clinitech.model.enums.ModuloAuditoria;
import com.utp.clinitech.model.enums.ResultadoAuditoria;
import com.utp.clinitech.model.enums.RolUsuario; // Usado para representar los roles de usuario en la aplicación.
import jakarta.annotation.PostConstruct; // Usado para ejecutar un método después de que la clase haya sido construida y sus dependencias inyectadas.
import java.util.List; // Usado para trabajar con listas de objetos.
import com.utp.clinitech.util.ArbolBusquedaPacientes; // Usado para manejar un árbol de búsqueda de pacientes para búsquedas rápidas.

@Service // Marca la clase como componente de servicio de lógica de negocio en Spring.
@Transactional(readOnly = true) // Por defecto, todas las operaciones de lectura se ejecutan en modo de solo lectura.
public class PacienteService {
  private final PacienteDAO pacientes; // DAO para operaciones de persistencia sobre la tabla de pacientes.
  private final CitaDAO citas; // DAO para verificar la relación entre médico y paciente a través de sus citas.
  private final CurrentUserService currentUser; // Servicio utilitario para validar usuario autenticado y sus permisos.
  private final AuditoriaService auditoria;
  private final ArbolBusquedaPacientes arbolPacientes = new ArbolBusquedaPacientes(); // Estructura ABB en memoria para búsquedas O(log n) y listado ordenado.

  // Constructor que recibe las dependencias requeridas mediante inyección de Spring.
  public PacienteService(PacienteDAO pacientes, CitaDAO citas, CurrentUserService currentUser, AuditoriaService auditoria) {
    this.pacientes = pacientes;
    this.citas = citas;
    this.currentUser = currentUser;
    this.auditoria = auditoria;
  }

  // Se ejecuta tras iniciar el servicio: carga solo pacientes activos de la BD al Árbol Binario de Búsqueda.
  @PostConstruct
  public void inicializarArbol() {
    pacientes.findByActivoTrue().forEach(arbolPacientes::insertar);
  }

  // Búsqueda rápida en memoria O(log n) por DNI usando el Árbol Binario de Búsqueda (restringido a gestión clínica).
  public PacienteResponse buscarPorDniEnArbol(String dni) {
    currentUser.requireRole(currentUser.required(), RolUsuario.ADMIN, RolUsuario.RECEPCIONISTA, RolUsuario.MEDICO); // Exclusivo para personal clínico y administrativo.
    String dniLimpio = dni == null ? "" : dni.trim();
    return arbolPacientes.buscarPorDni(dniLimpio) // Busca el nodo correspondiente al DNI en el ABB.
        .filter(p -> p.isActivo()) // Asegura que el paciente se encuentre en estado activo.
        .map(p -> ApiMapper.paciente(p)) // Transforma la entidad al DTO de respuesta.
        .orElseGet(() -> pacientes.findByDni(dniLimpio)
            .filter(p -> p.isActivo())
            .map(p -> {
              arbolPacientes.insertar(p); // Resincroniza el árbol si el registro faltaba en memoria
              return ApiMapper.paciente(p);
            })
            .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Paciente no encontrado en el sistema")));
  }

  // Obtiene todos los pacientes ordenados ascendentemente mediante el recorrido In-Orden (Izquierda - Raíz - Derecha).
  public List<PacienteResponse> listarEnOrdenArbol() {
    currentUser.requireRole(currentUser.required(), RolUsuario.ADMIN, RolUsuario.RECEPCIONISTA, RolUsuario.MEDICO); // Exclusivo para personal clínico y administrativo.
    return arbolPacientes.enOrden().stream() // Ejecuta el recorrido in-order en tiempo O(n).
        .filter(p -> p.isActivo())
        .map(p -> ApiMapper.paciente(p))
        .toList();
  }

  // Búsqueda y listado paginado en base de datos ordenado alfabéticamente por apellidos.
  public PageResponse<PacienteResponse> listar(String q, int page, int size) {
    currentUser.requireRole(currentUser.required(), RolUsuario.ADMIN, RolUsuario.RECEPCIONISTA, RolUsuario.MEDICO); // Exclusivo para personal clínico y administrativo.
    int paginaSegura = Math.max(0, page);
    int tamanioSeguro = Math.min(Math.max(1, size), 100);
    Page<Paciente> result = pacientes.buscarActivos(q == null ? "" : q.trim(),
        PageRequest.of(paginaSegura, tamanioSeguro, Sort.by("apellidos").ascending()));
    return PageResponse.from(result.map(ApiMapper::paciente)); // Retorna resultado encapsulado con metadatos de paginación.
  }

  // Obtiene la ficha de un paciente verificando estrictamente las políticas de privacidad y acceso.
  public PacienteResponse obtener(Long id) {
    Usuario actor = currentUser.required();
    Paciente paciente = buscar(id);
    boolean own = actor.getRol() == RolUsuario.PACIENTE && actor.getPaciente() != null
        && actor.getPaciente().getId().equals(id); // Verifica si es el propio paciente consultando su perfil.
    boolean treatingDoctor = actor.getRol() == RolUsuario.MEDICO && actor.getMedico() != null
        && citas.existsByMedicoIdAndPacienteId(actor.getMedico().getId(), id); // Verifica si es el médico tratante asignado.
    if (!own && !treatingDoctor && actor.getRol() != RolUsuario.ADMIN && actor.getRol() != RolUsuario.RECEPCIONISTA)
      throw new ApiException(HttpStatus.FORBIDDEN, "No puedes acceder a este paciente");
    return ApiMapper.paciente(paciente);
  }

  // Registra un nuevo paciente en base de datos y lo sincroniza en el Árbol Binario tras el commit.
  @Transactional
  public PacienteResponse crear(PacienteRequest request) {
    Usuario actor = currentUser.required();
    currentUser.requireRole(actor, RolUsuario.ADMIN, RolUsuario.RECEPCIONISTA);
    String dniLimpio = request.dni().trim();
    String correoLimpio = request.correo().trim().toLowerCase();
    if (pacientes.findByDni(dniLimpio).isPresent())
      throw new ApiException(HttpStatus.CONFLICT, "El DNI ya está registrado");
    if (pacientes.existsByCorreoIgnoreCase(correoLimpio))
      throw new ApiException(HttpStatus.CONFLICT, "El correo electrónico ya está registrado");
    Paciente paciente = new Paciente();
    paciente.actualizar(dniLimpio, request.nombres().trim(), request.apellidos().trim(), request.fechaNacimiento(),
        request.telefono().trim(), correoLimpio, request.direccion(), request.alergias(),
        request.historialMedico());
    Paciente guardado = pacientes.save(paciente); // Persiste en PostgreSQL.
    sincronizarDespuesDeCommit(() -> arbolPacientes.insertar(guardado));
    auditoria.registrar(actor, ModuloAuditoria.PACIENTES, "CREAR_PACIENTE", "Paciente", guardado.getId(),
        ResultadoAuditoria.EXITO,
        "Paciente registrado: " + guardado.nombreCompleto() + " (DNI " + guardado.getDni() + ")");
    return ApiMapper.paciente(guardado);
  }

  // Actualiza los datos del paciente y sincroniza los cambios en el Árbol Binario tras el commit.
  @Transactional
  public PacienteResponse actualizar(Long id, PacienteRequest request) {
    Usuario actor = currentUser.required();
    boolean own = actor.getRol() == RolUsuario.PACIENTE && actor.getPaciente() != null
        && actor.getPaciente().getId().equals(id);
    if (!own && actor.getRol() != RolUsuario.ADMIN && actor.getRol() != RolUsuario.RECEPCIONISTA)
      throw new ApiException(HttpStatus.FORBIDDEN, "No puedes modificar este paciente");
    Paciente paciente = buscar(id);

    // Valida que el nuevo DNI y correo no estén en uso por otro paciente
    String dniAnterior = paciente.getDni();
    String nuevoDni = request.dni().trim();
    String nuevoCorreo = request.correo().trim().toLowerCase();
    if (!dniAnterior.equalsIgnoreCase(nuevoDni) && pacientes.findByDni(nuevoDni).isPresent()) {
      throw new ApiException(HttpStatus.CONFLICT, "El DNI ya está registrado por otro paciente");
    }
    if (!paciente.getCorreo().equalsIgnoreCase(nuevoCorreo)
        && pacientes.findByCorreoIgnoreCase(nuevoCorreo).filter(p -> !p.getId().equals(id)).isPresent()) {
      throw new ApiException(HttpStatus.CONFLICT, "El correo electrónico ya está registrado por otro paciente");
    }

    // Un paciente no puede auto-modificar su historial médico oficial; solo ADMIN o RECEPCIONISTA/MÉDICO
    String historialMedico = (actor.getRol() == RolUsuario.PACIENTE)
        ? paciente.getHistorialMedico()
        : request.historialMedico();

    paciente.actualizar(nuevoDni, request.nombres().trim(), request.apellidos().trim(), request.fechaNacimiento(),
        request.telefono().trim(), nuevoCorreo, request.direccion(), request.alergias(),
        historialMedico);
    boolean cambioDni = !dniAnterior.equalsIgnoreCase(nuevoDni);
    sincronizarDespuesDeCommit(() -> {
      if (cambioDni) {
        arbolPacientes.eliminar(dniAnterior);
      }
      arbolPacientes.insertar(paciente);
    });
    auditoria.registrar(actor, ModuloAuditoria.PACIENTES, "ACTUALIZAR_PACIENTE", "Paciente", paciente.getId(),
        ResultadoAuditoria.EXITO,
        "Ficha actualizada para " + paciente.nombreCompleto() + " (DNI " + paciente.getDni() + ")");
    return ApiMapper.paciente(paciente);
  }

  // Da de baja lógica a un paciente en la base de datos y lo elimina del índice del Árbol Binario tras el commit.
  @Transactional
  public void desactivar(Long id) {
    Usuario actor = currentUser.required();
    currentUser.requireRole(actor, RolUsuario.ADMIN);
    Paciente paciente = buscar(id);
    String dni = paciente.getDni();
    paciente.cambiarEstado(false); // Inactiva lógicamente el registro.
    sincronizarDespuesDeCommit(() -> arbolPacientes.eliminar(dni));
    auditoria.registrar(actor, ModuloAuditoria.PACIENTES, "DESACTIVAR_PACIENTE", "Paciente", paciente.getId(),
        ResultadoAuditoria.EXITO,
        "Paciente desactivado: " + paciente.nombreCompleto() + " (DNI " + dni + ")");
  }

  // Registra un nuevo paciente desde el flujo de autoregistro público y lo indexa en el árbol tras el commit.
  @Transactional
  public Paciente registrarNuevoPaciente(Paciente paciente) {
    if (pacientes.findByDni(paciente.getDni()).isPresent()) {
      throw new ApiException(HttpStatus.CONFLICT, "El DNI ya está registrado");
    }
    if (pacientes.existsByCorreoIgnoreCase(paciente.getCorreo())) {
      throw new ApiException(HttpStatus.CONFLICT, "El correo electrónico ya está registrado");
    }
    Paciente guardado = pacientes.save(paciente);
    sincronizarDespuesDeCommit(() -> arbolPacientes.insertar(guardado));
    return guardado;
  }

  // Método auxiliar privado para buscar un paciente por ID en la BD o lanzar 404 NOT_FOUND.
  private Paciente buscar(Long id) {
    return pacientes.findById(id).orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Paciente no encontrado"));
  }

  // Elimina físicamente un paciente y su nodo del Árbol Binario siempre que no posea citas registradas.
  @Transactional
  public void eliminarSiNoTieneCitas(Long id) {
    if (!citas.existsByPacienteId(id)) {
      pacientes.findById(id).ifPresent(p -> {
        String dni = p.getDni();
        pacientes.delete(p);
        TransactionCallbacks.afterCommit(() -> arbolPacientes.eliminar(dni));
      });
    }
  }

  private void sincronizarDespuesDeCommit(Runnable accion) {
    TransactionCallbacks.afterCommit(accion);
  }
}
