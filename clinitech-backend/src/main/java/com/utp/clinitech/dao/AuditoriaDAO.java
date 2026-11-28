package com.utp.clinitech.dao;

import java.time.OffsetDateTime;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import com.utp.clinitech.model.AuditoriaEvento;
import com.utp.clinitech.model.enums.ResultadoAuditoria;

public interface AuditoriaDAO extends JpaRepository<AuditoriaEvento, Long>, JpaSpecificationExecutor<AuditoriaEvento> {

  long countByFechaHoraGreaterThanEqualAndFechaHoraLessThan(OffsetDateTime inicio, OffsetDateTime fin);

  long countByResultadoAndFechaHoraGreaterThanEqualAndFechaHoraLessThan(
      ResultadoAuditoria resultado, OffsetDateTime inicio, OffsetDateTime fin);

  long countByAccionAndFechaHoraGreaterThanEqualAndFechaHoraLessThan(
      String accion, OffsetDateTime inicio, OffsetDateTime fin);

  @Query("""
      SELECT COUNT(DISTINCT e.usuarioUsername)
      FROM AuditoriaEvento e
      WHERE e.fechaHora >= :inicio AND e.fechaHora < :fin
      """)
  long contarUsuariosDistintos(@Param("inicio") OffsetDateTime inicio, @Param("fin") OffsetDateTime fin);

  @Query("""
      SELECT COUNT(e),
             COALESCE(SUM(CASE WHEN e.resultado = com.utp.clinitech.model.enums.ResultadoAuditoria.EXITO THEN 1 ELSE 0 END), 0),
             COALESCE(SUM(CASE WHEN e.resultado = com.utp.clinitech.model.enums.ResultadoAuditoria.FALLO THEN 1 ELSE 0 END), 0),
             COALESCE(SUM(CASE WHEN e.accion = 'LOGIN_FALLIDO' THEN 1 ELSE 0 END), 0),
             COUNT(DISTINCT e.usuarioUsername)
      FROM AuditoriaEvento e
      WHERE e.fechaHora >= :inicio AND e.fechaHora < :fin
      """)
  Object[] obtenerMetricasPeriodo(@Param("inicio") OffsetDateTime inicio, @Param("fin") OffsetDateTime fin);

  @Query("""
      SELECT e.modulo, COUNT(e)
      FROM AuditoriaEvento e
      WHERE e.fechaHora >= :inicio AND e.fechaHora < :fin
      GROUP BY e.modulo
      ORDER BY COUNT(e) DESC
      """)
  List<Object[]> contarPorModulo(@Param("inicio") OffsetDateTime inicio, @Param("fin") OffsetDateTime fin);
}
