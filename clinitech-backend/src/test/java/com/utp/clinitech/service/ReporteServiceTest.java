package com.utp.clinitech.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.List;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.test.util.ReflectionTestUtils;

import com.utp.clinitech.dao.CitaDAO;
import com.utp.clinitech.dto.ReporteAdministrativoResponse;
import com.utp.clinitech.exception.ApiException;
import com.utp.clinitech.model.Cita;
import com.utp.clinitech.model.Medico;
import com.utp.clinitech.model.Paciente;
import com.utp.clinitech.model.Usuario;
import com.utp.clinitech.model.enums.EstadoCita;
import com.utp.clinitech.model.enums.PrioridadCita;
import com.utp.clinitech.model.enums.RolUsuario;

@ExtendWith(MockitoExtension.class)
class ReporteServiceTest {

  @Mock
  private CitaDAO citaDAO;

  @Mock
  private CurrentUserService currentUser;

  private ReporteService reporteService;

  @BeforeEach
  void setUp() {
    reporteService = new ReporteService(citaDAO, currentUser);
  }

  @Test
  @DisplayName("resumen debe calcular métricas únicas del período y excluir citas canceladas del ranking médico")
  void testResumenExcluyeCanceladasDelRankingYCuentaUnicosDelPeriodo() {
    Usuario admin = new Usuario("admin", "hash", RolUsuario.ADMIN, null, null);
    when(currentUser.required()).thenReturn(admin);

    Medico med1 = new Medico();
    ReflectionTestUtils.setField(med1, "id", 1L);
    ReflectionTestUtils.setField(med1, "nombres", "Ana");
    ReflectionTestUtils.setField(med1, "apellidos", "Torres");

    Medico med2 = new Medico();
    ReflectionTestUtils.setField(med2, "id", 2L);
    ReflectionTestUtils.setField(med2, "nombres", "Luis");
    ReflectionTestUtils.setField(med2, "apellidos", "Diaz");

    Paciente pac1 = new Paciente();
    ReflectionTestUtils.setField(pac1, "id", 10L);
    Paciente pac2 = new Paciente();
    ReflectionTestUtils.setField(pac2, "id", 20L);

    OffsetDateTime now = OffsetDateTime.now();
    Cita c1 = new Cita(pac1, med1, now, PrioridadCita.NORMAL, "Control 1");
    c1.cambiarEstado(EstadoCita.ATENDIDA);

    Cita c2 = new Cita(pac1, med1, now.plusHours(1), PrioridadCita.NORMAL, "Control 2");
    c2.cambiarEstado(EstadoCita.CONFIRMADA);

    // Dos citas canceladas para med2 NO deben ponerlo en el ranking ni como activo del período
    Cita c3 = new Cita(pac2, med2, now.plusHours(2), PrioridadCita.NORMAL, "Cancelada 1");
    c3.cambiarEstado(EstadoCita.CANCELADA);

    when(citaDAO.findByFechaHoraBetween(any(), any())).thenReturn(List.of(c1, c2, c3));

    LocalDate hoy = LocalDate.now();
    ReporteAdministrativoResponse res = reporteService.resumen(hoy.minusDays(7), hoy);

    assertEquals(3, res.totalCitas());
    assertEquals(1, res.citasAtendidas());
    assertEquals(1, res.citasCanceladas());
    assertEquals(1, res.medicosActivos(), "Solo med1 tuvo citas no canceladas en el período");
    assertEquals(1, res.pacientesActivos(), "Solo pac1 tuvo citas no canceladas en el período");
    assertEquals(1, res.medicosMasSolicitados().size());
    assertEquals(1L, res.medicosMasSolicitados().get(0).medicoId());
    assertEquals(2L, res.medicosMasSolicitados().get(0).citas());
  }

  @Test
  @DisplayName("resumen debe rechazar rangos invertidos o mayores a 1 año con BAD_REQUEST")
  void testResumenValidaRangoFechas() {
    Usuario admin = new Usuario("admin", "hash", RolUsuario.ADMIN, null, null);
    when(currentUser.required()).thenReturn(admin);

    LocalDate hoy = LocalDate.now();
    ApiException exInvertido = assertThrows(ApiException.class,
        () -> reporteService.resumen(hoy, hoy.minusDays(1)));
    assertEquals(HttpStatus.BAD_REQUEST, exInvertido.getStatus());

    ApiException exExcedido = assertThrows(ApiException.class,
        () -> reporteService.resumen(hoy.minusDays(400), hoy));
    assertEquals(HttpStatus.BAD_REQUEST, exExcedido.getStatus());
  }
}
