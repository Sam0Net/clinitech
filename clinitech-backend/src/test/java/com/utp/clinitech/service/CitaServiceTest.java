package com.utp.clinitech.service;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.test.util.ReflectionTestUtils;

import com.utp.clinitech.dao.CitaDAO;
import com.utp.clinitech.dao.PacienteDAO;
import com.utp.clinitech.dto.CambiarEstadoCitaRequest;
import com.utp.clinitech.dto.CambiarPrioridadCitaRequest;
import com.utp.clinitech.dto.CitaRequest;
import com.utp.clinitech.dto.CitaResponse;
import com.utp.clinitech.exception.ApiException;
import com.utp.clinitech.model.Cita;
import com.utp.clinitech.model.Especialidad;
import com.utp.clinitech.model.Medico;
import com.utp.clinitech.model.Paciente;
import com.utp.clinitech.model.Usuario;
import com.utp.clinitech.model.enums.EstadoCita;
import com.utp.clinitech.model.enums.PrioridadCita;
import com.utp.clinitech.model.enums.RolUsuario;

@ExtendWith(MockitoExtension.class)
class CitaServiceTest {

  @Mock
  private CitaDAO citaDAO;

  @Mock
  private PacienteDAO pacienteDAO;

  @Mock
  private MedicoService medicoService;

  @Mock
  private CurrentUserService currentUser;

  @Mock
  private AuditoriaService auditoriaService;

  private CitaService citaService;

  @BeforeEach
  void setUp() {
    citaService = new CitaService(citaDAO, pacienteDAO, medicoService, currentUser, auditoriaService);
  }

  @Test
  @DisplayName("crear cita por PACIENTE debe forzar prioridad NORMAL aunque solicite URGENTE")
  void testCrearCitaPorPacienteFuerzaPrioridadNormal() {
    Paciente paciente = new Paciente();
    ReflectionTestUtils.setField(paciente, "id", 100L);

    Usuario pacienteUser = new Usuario("paciente1", "hash", RolUsuario.PACIENTE, paciente, null);
    when(currentUser.required()).thenReturn(pacienteUser);

    Medico medico = new Medico();
    ReflectionTestUtils.setField(medico, "id", 50L);
    ReflectionTestUtils.setField(medico, "nombres", "Carlos");
    ReflectionTestUtils.setField(medico, "apellidos", "Soto");
    Especialidad esp = new Especialidad("Cardiología", "Corazón");
    ReflectionTestUtils.setField(esp, "id", 1L);
    ReflectionTestUtils.setField(medico, "especialidad", esp);

    when(pacienteDAO.findById(100L)).thenReturn(Optional.of(paciente));
    when(medicoService.entidad(50L)).thenReturn(medico);
    when(citaDAO.existsByMedicoIdAndFechaHoraAndEstadoNot(eq(50L), any(), eq(EstadoCita.CANCELADA))).thenReturn(false);
    when(citaDAO.existsByPacienteIdAndFechaHoraAndEstadoNot(eq(100L), any(), eq(EstadoCita.CANCELADA))).thenReturn(false);

    ArgumentCaptor<Cita> citaCaptor = ArgumentCaptor.forClass(Cita.class);
    when(citaDAO.save(citaCaptor.capture())).thenAnswer(invocation -> {
      Cita c = invocation.getArgument(0);
      ReflectionTestUtils.setField(c, "id", 999L);
      return c;
    });

    OffsetDateTime fechaHora = OffsetDateTime.now().plusDays(2);
    CitaRequest requestConUrgente = new CitaRequest(100L, 50L, fechaHora, PrioridadCita.URGENTE, "Dolor leve");

    CitaResponse response = citaService.crear(requestConUrgente);

    assertEquals(PrioridadCita.NORMAL, response.prioridad(),
        "La prioridad de una cita agendada por paciente debe forzarse a NORMAL");
    assertEquals(PrioridadCita.NORMAL, citaCaptor.getValue().getPrioridad());
  }

  @Test
  @DisplayName("crear cita debe rechazar doble reserva del mismo paciente en el mismo horario")
  void testCrearCitaRechazaDobleReservaPaciente() {
    Paciente paciente = new Paciente();
    ReflectionTestUtils.setField(paciente, "id", 100L);
    Usuario admin = new Usuario("admin", "hash", RolUsuario.ADMIN, null, null);
    when(currentUser.required()).thenReturn(admin);

    Medico medico = new Medico();
    ReflectionTestUtils.setField(medico, "id", 50L);
    when(medicoService.entidad(50L)).thenReturn(medico);
    when(citaDAO.existsByMedicoIdAndFechaHoraAndEstadoNot(eq(50L), any(), eq(EstadoCita.CANCELADA))).thenReturn(false);
    when(citaDAO.existsByPacienteIdAndFechaHoraAndEstadoNot(eq(100L), any(), eq(EstadoCita.CANCELADA))).thenReturn(true);

    CitaRequest req = new CitaRequest(100L, 50L, OffsetDateTime.now().plusDays(1), PrioridadCita.NORMAL, "Control");
    ApiException ex = assertThrows(ApiException.class, () -> citaService.crear(req));

    assertEquals(HttpStatus.CONFLICT, ex.getStatus());
  }

  @Test
  @DisplayName("disponibilidad debe excluir citas ocupadas guardadas en UTC aunque los slots usen America/Lima")
  void testDisponibilidadExcluyeOcupadosEnDistintoOffset() {
    Usuario actor = new Usuario("admin", "hash", RolUsuario.ADMIN, null, null);
    when(currentUser.required()).thenReturn(actor);

    Medico medico = new Medico();
    ReflectionTestUtils.setField(medico, "id", 50L);
    ReflectionTestUtils.setField(medico, "horarioAtencion", "09:00 - 11:00");
    when(medicoService.entidad(50L)).thenReturn(medico);

    LocalDate fechaFutura = LocalDate.now(ZoneId.of("America/Lima")).plusDays(3);
    // 09:30 America/Lima equivale a 14:30Z en UTC (como devuelve Hibernate con time_zone=UTC)
    OffsetDateTime ocupadoUtc = fechaFutura.atTime(9, 30).atZone(ZoneId.of("America/Lima"))
        .withZoneSameInstant(ZoneOffset.UTC).toOffsetDateTime();
    OffsetDateTime canceladoUtc = fechaFutura.atTime(10, 0).atZone(ZoneId.of("America/Lima"))
        .withZoneSameInstant(ZoneOffset.UTC).toOffsetDateTime();

    Cita citaOcupada = new Cita(new Paciente(), medico, ocupadoUtc, PrioridadCita.NORMAL, "Control");
    Cita citaCancelada = new Cita(new Paciente(), medico, canceladoUtc, PrioridadCita.NORMAL, "Cancelada");
    citaCancelada.cambiarEstado(EstadoCita.CANCELADA);

    when(citaDAO.findByMedicoIdAndFechaHoraBetweenOrderByFechaHoraAsc(eq(50L), any(), any()))
        .thenReturn(List.of(citaOcupada, citaCancelada));

    List<OffsetDateTime> disponibles = citaService.disponibilidad(50L, fechaFutura);

    assertEquals(3, disponibles.size(), "Deben quedar 09:00, 10:00 (cancelada liberada) y 10:30");
    assertFalse(disponibles.stream().anyMatch(s -> s.toInstant().equals(ocupadoUtc.toInstant())),
        "El horario ocupado en UTC no debe aparecer como disponible");
    assertTrue(disponibles.stream().anyMatch(s -> s.toInstant().equals(canceladoUtc.toInstant())),
        "El horario de una cita cancelada sí debe volver a aparecer disponible");
  }

  @Test
  @DisplayName("obtenerRangoSlots debe parsear formatos flexibles con medias horas y horas de 1 dígito")
  void testObtenerRangoSlotsFlexible() {
    assertArrayEquals(new int[] { 17, 29 }, citaService.obtenerRangoSlots("8:30 - 14:30"));
    assertArrayEquals(new int[] { 16, 32 }, citaService.obtenerRangoSlots("08:00 a 16:00"));
    assertArrayEquals(new int[] { 16, 36 }, citaService.obtenerRangoSlots("formato inválido"));
  }

  @Test
  @DisplayName("cambiarEstado debe rechazar reactivar cita CANCELADA o marcar ATENDIDA sin consulta")
  void testCambiarEstadoTransicionesInvalidas() {
    Paciente paciente = new Paciente();
    ReflectionTestUtils.setField(paciente, "id", 100L);
    Medico medico = new Medico();
    ReflectionTestUtils.setField(medico, "id", 50L);

    Usuario admin = new Usuario("admin", "hash", RolUsuario.ADMIN, null, null);
    when(currentUser.required()).thenReturn(admin);

    Cita cancelada = new Cita(paciente, medico, OffsetDateTime.now().plusDays(1), PrioridadCita.NORMAL, "Control");
    cancelada.cambiarEstado(EstadoCita.CANCELADA);
    when(citaDAO.findById(10L)).thenReturn(Optional.of(cancelada));

    ApiException exCancelada = assertThrows(ApiException.class,
        () -> citaService.cambiarEstado(10L, new CambiarEstadoCitaRequest(EstadoCita.CONFIRMADA)));
    assertEquals(HttpStatus.CONFLICT, exCancelada.getStatus());

    Cita pendiente = new Cita(paciente, medico, OffsetDateTime.now().plusDays(1), PrioridadCita.NORMAL, "Control");
    when(citaDAO.findById(11L)).thenReturn(Optional.of(pendiente));

    ApiException exAtendida = assertThrows(ApiException.class,
        () -> citaService.cambiarEstado(11L, new CambiarEstadoCitaRequest(EstadoCita.ATENDIDA)));
    assertEquals(HttpStatus.CONFLICT, exAtendida.getStatus());
  }

  @Test
  @DisplayName("cambiarPrioridad debe permitir a RECEPCIONISTA y ADMIN modificar la prioridad de una cita")
  void testCambiarPrioridadPermiteRecepcionista() {
    Paciente paciente = new Paciente();
    ReflectionTestUtils.setField(paciente, "id", 100L);
    Medico medico = new Medico();
    ReflectionTestUtils.setField(medico, "id", 50L);
    Especialidad esp = new Especialidad("Medicina General", "Atención primaria");
    ReflectionTestUtils.setField(medico, "especialidad", esp);

    Cita cita = new Cita(paciente, medico, OffsetDateTime.now().plusDays(1), PrioridadCita.NORMAL, "Fiebre alta");
    ReflectionTestUtils.setField(cita, "id", 333L);

    Usuario recepcionista = new Usuario("recep1", "hash", RolUsuario.RECEPCIONISTA, null, null);
    when(currentUser.required()).thenReturn(recepcionista);
    when(citaDAO.findById(333L)).thenReturn(Optional.of(cita));

    CitaResponse response = citaService.cambiarPrioridad(333L, new CambiarPrioridadCitaRequest(PrioridadCita.URGENTE));

    assertEquals(PrioridadCita.URGENTE, response.prioridad());
    assertEquals(PrioridadCita.URGENTE, cita.getPrioridad());
    verify(currentUser).requireRole(recepcionista, RolUsuario.ADMIN, RolUsuario.RECEPCIONISTA);
  }

  @Test
  @DisplayName("cambiarPrioridad debe lanzar FORBIDDEN si el actor es PACIENTE o MEDICO")
  void testCambiarPrioridadRechazaRolesNoAutorizados() {
    Paciente paciente = new Paciente();
    ReflectionTestUtils.setField(paciente, "id", 100L);
    Medico medico = new Medico();
    ReflectionTestUtils.setField(medico, "id", 50L);

    Cita cita = new Cita(paciente, medico, OffsetDateTime.now().plusDays(1), PrioridadCita.NORMAL, "Control");
    ReflectionTestUtils.setField(cita, "id", 333L);

    Usuario medicoUser = new Usuario("medico1", "hash", RolUsuario.MEDICO, null, medico);
    when(currentUser.required()).thenReturn(medicoUser);
    when(citaDAO.findById(333L)).thenReturn(Optional.of(cita));
    doThrow(new ApiException(HttpStatus.FORBIDDEN, "No tienes permiso para esta operación"))
        .when(currentUser).requireRole(medicoUser, RolUsuario.ADMIN, RolUsuario.RECEPCIONISTA);

    ApiException ex = assertThrows(ApiException.class,
        () -> citaService.cambiarPrioridad(333L, new CambiarPrioridadCitaRequest(PrioridadCita.URGENTE)));

    assertEquals(HttpStatus.FORBIDDEN, ex.getStatus());
  }

  @Test
  @DisplayName("cambiarEstado debe rechazar al rol MEDICO con FORBIDDEN (acciones exclusivas de ventanilla)")
  void testCambiarEstadoRechazaMedico() {
    Paciente paciente = new Paciente();
    ReflectionTestUtils.setField(paciente, "id", 100L);
    Medico medico = new Medico();
    ReflectionTestUtils.setField(medico, "id", 50L);

    Cita cita = new Cita(paciente, medico, OffsetDateTime.now().plusDays(1), PrioridadCita.NORMAL, "Control");
    ReflectionTestUtils.setField(cita, "id", 334L);

    Usuario medicoUser = new Usuario("medico1", "hash", RolUsuario.MEDICO, null, medico);
    when(currentUser.required()).thenReturn(medicoUser);
    when(citaDAO.findById(334L)).thenReturn(Optional.of(cita));
    doThrow(new ApiException(HttpStatus.FORBIDDEN, "No tienes permiso para esta operación"))
        .when(currentUser).requireRole(medicoUser, RolUsuario.ADMIN, RolUsuario.RECEPCIONISTA);

    ApiException ex = assertThrows(ApiException.class,
        () -> citaService.cambiarEstado(334L, new CambiarEstadoCitaRequest(EstadoCita.CONFIRMADA)));

    assertEquals(HttpStatus.FORBIDDEN, ex.getStatus());
  }
}
