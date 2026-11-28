package com.utp.clinitech.service;

import java.time.LocalDate; // Usado para representar los límites de fecha del reporte solicitado.
import java.time.OffsetDateTime; // Usado para calcular marcas de tiempo con inicio y fin de día con zona horaria.
import java.time.ZoneId; // Usado para ajustar las fechas a la zona horaria de Lima (America/Lima).
import java.time.temporal.ChronoUnit; // Usado para calcular la diferencia en días y validar el rango máximo permitido.
import java.util.Comparator; // Usado para ordenar el ranking de médicos según cantidad de citas.
import java.util.HashMap; // Usado para agrupar las citas por identificador de médico.
import java.util.HashSet; // Usado para contabilizar médicos y pacientes únicos dentro del período.
import java.util.List; // Usado para manipular colecciones de citas y resultados del top de médicos.
import java.util.Map; // Usado para estructurar el mapa de agregación de métricas.
import java.util.Set; // Usado para evitar duplicados al contar médicos y pacientes únicos del período.
import org.springframework.http.HttpStatus; // Usado para devolver 400 BAD_REQUEST si las fechas son inválidas.
import org.springframework.stereotype.Service; // Usado para registrar la clase como componente de servicio en Spring.
import org.springframework.transaction.annotation.Transactional; // Usado para ejecutar las lecturas en modo de solo lectura.
import com.utp.clinitech.dao.CitaDAO; // Usado para consultar las citas comprendidas en el rango de fechas.
import com.utp.clinitech.dto.ReporteAdministrativoResponse; // Usado para estructurar el reporte de salida para el Administrador.
import com.utp.clinitech.exception.ApiException; // Usado para lanzar errores de validación de fechas del reporte.
import com.utp.clinitech.model.Cita; // Usado para procesar cada cita y sus estados.
import com.utp.clinitech.model.enums.EstadoCita; // Usado para filtrar citas según condición ATENDIDA o CANCELADA.
import com.utp.clinitech.model.enums.RolUsuario; // Usado para asegurar que solo el ADMIN pueda consultar reportes.

// Servicio responsable de compilar estadísticas operativas y ranking de atención hospitalaria.
@Service
@Transactional(readOnly = true)
public class ReporteService {
  private static final ZoneId CLINIC_ZONE = ZoneId.of("America/Lima");
  private final CitaDAO citas;
  private final CurrentUserService currentUser;

  public ReporteService(CitaDAO citas, CurrentUserService currentUser) {
    this.citas = citas;
    this.currentUser = currentUser;
  }

  // Genera el consolidado de métricas del período y top 5 de médicos con mayor demanda (excluyendo canceladas).
  public ReporteAdministrativoResponse resumen(LocalDate desde, LocalDate hasta) {
    currentUser.requireRole(currentUser.required(), RolUsuario.ADMIN);
    if (desde == null || hasta == null || hasta.isBefore(desde) || ChronoUnit.DAYS.between(desde, hasta) > 366) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "El rango de fechas es inválido o excede un año");
    }
    OffsetDateTime inicio = desde.atStartOfDay(CLINIC_ZONE).toOffsetDateTime();
    OffsetDateTime fin = hasta.plusDays(1).atStartOfDay(CLINIC_ZONE).toOffsetDateTime();
    List<Cita> periodo = citas.findByFechaHoraBetween(inicio, fin);

    long atendidas = 0;
    long canceladas = 0;
    Set<Long> medicosDelPeriodo = new HashSet<>();
    Set<Long> pacientesDelPeriodo = new HashSet<>();
    Map<Long, ReporteAdministrativoResponse.MedicoSolicitado> grouped = new HashMap<>();

    for (Cita cita : periodo) {
      if (cita.getEstado() == EstadoCita.ATENDIDA) {
        atendidas++;
      }
      if (cita.getEstado() == EstadoCita.CANCELADA) {
        canceladas++;
        continue; // Las citas canceladas no cuentan en el ranking de demanda ni en atención efectiva del período.
      }
      Long medicoId = cita.getMedico().getId();
      medicosDelPeriodo.add(medicoId);
      pacientesDelPeriodo.add(cita.getPaciente().getId());
      grouped.merge(
          medicoId,
          new ReporteAdministrativoResponse.MedicoSolicitado(medicoId, cita.getMedico().nombreCompleto(), 1),
          (a, b) -> new ReporteAdministrativoResponse.MedicoSolicitado(a.medicoId(), a.nombre(), a.citas() + 1));
    }

    List<ReporteAdministrativoResponse.MedicoSolicitado> top = grouped.values().stream()
        .sorted(Comparator.comparingLong(ReporteAdministrativoResponse.MedicoSolicitado::citas).reversed()
            .thenComparing(ReporteAdministrativoResponse.MedicoSolicitado::nombre))
        .limit(5)
        .toList();

    return new ReporteAdministrativoResponse(
        desde,
        hasta,
        periodo.size(),
        atendidas,
        canceladas,
        medicosDelPeriodo.size(),
        pacientesDelPeriodo.size(),
        top);
  }
}
