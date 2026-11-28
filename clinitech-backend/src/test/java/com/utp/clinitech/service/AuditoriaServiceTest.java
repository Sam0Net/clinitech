package com.utp.clinitech.service;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.when;

import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.http.HttpStatus;
import org.springframework.test.util.ReflectionTestUtils;
import com.utp.clinitech.dao.AuditoriaDAO;
import com.utp.clinitech.dto.AuditoriaEventoResponse;
import com.utp.clinitech.exception.ApiException;
import com.utp.clinitech.model.AuditoriaEvento;
import com.utp.clinitech.model.Usuario;
import com.utp.clinitech.model.enums.ModuloAuditoria;
import com.utp.clinitech.model.enums.ResultadoAuditoria;
import com.utp.clinitech.model.enums.RolUsuario;

@ExtendWith(MockitoExtension.class)
class AuditoriaServiceTest {

  @Mock
  private AuditoriaDAO auditoriaDAO;

  @Mock
  private CurrentUserService currentUser;

  private AuditoriaService auditoriaService;

  @BeforeEach
  void setUp() {
    auditoriaService = new AuditoriaService(auditoriaDAO, currentUser);
  }

  @Test
  @DisplayName("registrar persiste el evento y lo agrega a la lista en memoria consultable por ADMIN")
  void testRegistrarYConsultarRecientes() {
    Usuario admin = new Usuario("admin", "hash", RolUsuario.ADMIN, null, null);
    ReflectionTestUtils.setField(admin, "id", 1L);

    when(auditoriaDAO.save(any(AuditoriaEvento.class))).thenAnswer(inv -> {
      AuditoriaEvento ev = inv.getArgument(0);
      ReflectionTestUtils.setField(ev, "id", 42L);
      return ev;
    });
    when(currentUser.required()).thenReturn(admin);

    auditoriaService.registrar(admin, ModuloAuditoria.CITAS, "CREAR_CITA", "Cita", 99L,
        ResultadoAuditoria.EXITO, "Cita registrada");

    List<AuditoriaEventoResponse> recientes = auditoriaService.recientes(null, null, 10);
    assertEquals(1, recientes.size());
    assertEquals(42L, recientes.get(0).id());
    assertEquals("CREAR_CITA", recientes.get(0).accion());
    assertEquals("admin", recientes.get(0).usuarioUsername());
  }

  @Test
  @DisplayName("Un fallo al guardar auditoría nunca debe interrumpir la operación clínica principal")
  void testErrorPersistenciaNoPropagaExcepcion() {
    Usuario admin = new Usuario("admin", "hash", RolUsuario.ADMIN, null, null);
    when(auditoriaDAO.save(any(AuditoriaEvento.class))).thenThrow(new RuntimeException("BD no disponible"));

    assertDoesNotThrow(() -> auditoriaService.registrar(
        admin, ModuloAuditoria.AUTH, "LOGIN_EXITOSO", "Usuario", 1L, ResultadoAuditoria.EXITO, "Ok"));
  }

  @Test
  @DisplayName("Usuarios no ADMIN reciben 403 FORBIDDEN al intentar consultar la bitácora")
  void testAccesoSoloAdmin() {
    Usuario medico = new Usuario("dr.garcia", "hash", RolUsuario.MEDICO, null, null);
    when(currentUser.required()).thenReturn(medico);
    doThrow(new ApiException(HttpStatus.FORBIDDEN, "No tienes permiso para esta operación"))
        .when(currentUser).requireRole(medico, RolUsuario.ADMIN);

    ApiException ex = assertThrows(ApiException.class,
        () -> auditoriaService.listar(null, null, null, null, null, 0, 20));
    assertEquals(HttpStatus.FORBIDDEN, ex.getStatus());
  }

  @Test
  @DisplayName("resumen rechaza rangos de fechas invertidos o superiores a un año con 400 BAD_REQUEST")
  void testResumenRangoInvalido() {
    Usuario admin = new Usuario("admin", "hash", RolUsuario.ADMIN, null, null);
    when(currentUser.required()).thenReturn(admin);

    LocalDate hoy = LocalDate.now();
    ApiException invertido = assertThrows(ApiException.class,
        () -> auditoriaService.resumen(hoy, hoy.minusDays(5)));
    assertEquals(HttpStatus.BAD_REQUEST, invertido.getStatus());

    ApiException muyLargo = assertThrows(ApiException.class,
        () -> auditoriaService.resumen(hoy.minusDays(400), hoy));
    assertEquals(HttpStatus.BAD_REQUEST, muyLargo.getStatus());
  }

  @Test
  @DisplayName("exportarCsv genera UTF-8 con BOM y neutraliza fórmulas peligrosas (CSV Injection)")
  @SuppressWarnings("unchecked")
  void testExportarCsvSanitizaFormulas() {
    Usuario admin = new Usuario("admin", "hash", RolUsuario.ADMIN, null, null);
    when(currentUser.required()).thenReturn(admin);

    AuditoriaEvento peligroso = new AuditoriaEvento(
        1L, "=cmd|'/C calc'!A0", "ADMIN", ModuloAuditoria.PACIENTES,
        "CREAR_PACIENTE", "Paciente", "5", ResultadoAuditoria.EXITO,
        "+SUM(A1:A2), paciente \"test\"", "127.0.0.1");
    ReflectionTestUtils.setField(peligroso, "id", 7L);

    when(auditoriaDAO.findAll(any(Specification.class), any(Pageable.class)))
        .thenReturn(new PageImpl<>(List.of(peligroso)));

    byte[] bytes = auditoriaService.exportarCsv(null, null, null, null, null);
    String csv = new String(bytes, StandardCharsets.UTF_8);

    assertTrue(csv.startsWith("\uFEFFID,FechaHora,Usuario"));
    assertTrue(csv.contains("\"'=cmd|'/C calc'!A0\""));
    assertTrue(csv.contains("\"'+SUM(A1:A2), paciente \"\"test\"\"\""));
    assertFalse(csv.contains(",=cmd"));
  }
}
