package com.utp.clinitech.util;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import com.utp.clinitech.model.AuditoriaEvento;
import com.utp.clinitech.model.enums.ModuloAuditoria;
import com.utp.clinitech.model.enums.ResultadoAuditoria;

class BitacoraAuditoriaListaTest {

  private AuditoriaEvento crearEvento(String accion, ModuloAuditoria modulo, ResultadoAuditoria resultado) {
    return new AuditoriaEvento(1L, "admin", "ADMIN", modulo, accion, "Entidad", "1", resultado, "Detalle " + accion, "127.0.0.1");
  }

  @Test
  @DisplayName("agregarAlInicio mantiene orden LIFO y evicta los eventos más antiguos al superar capacidad")
  void testOrdenLifoYEviccionAcotada() {
    BitacoraAuditoriaLista lista = new BitacoraAuditoriaLista(3);

    lista.agregarAlInicio(crearEvento("EV1", ModuloAuditoria.AUTH, ResultadoAuditoria.EXITO));
    lista.agregarAlInicio(crearEvento("EV2", ModuloAuditoria.CITAS, ResultadoAuditoria.EXITO));
    lista.agregarAlInicio(crearEvento("EV3", ModuloAuditoria.PACIENTES, ResultadoAuditoria.EXITO));
    lista.agregarAlInicio(crearEvento("EV4", ModuloAuditoria.MEDICOS, ResultadoAuditoria.EXITO));
    lista.agregarAlInicio(crearEvento("EV5", ModuloAuditoria.USUARIOS, ResultadoAuditoria.FALLO));

    assertEquals(3, lista.tamanio());
    assertEquals("EV5", lista.primero().orElseThrow().getAccion());
    assertEquals("EV3", lista.ultimo().orElseThrow().getAccion());

    List<String> acciones = lista.ultimos(10).stream().map(AuditoriaEvento::getAccion).toList();
    assertEquals(List.of("EV5", "EV4", "EV3"), acciones);
  }

  @Test
  @DisplayName("agregarAlFinal preserva orden de precarga DESC y respeta la capacidad máxima")
  void testAgregarAlFinalPrecarga() {
    BitacoraAuditoriaLista lista = new BitacoraAuditoriaLista(2);
    lista.agregarAlFinal(crearEvento("RECIENTE", ModuloAuditoria.AUTH, ResultadoAuditoria.EXITO));
    lista.agregarAlFinal(crearEvento("ANTIGUO", ModuloAuditoria.AUTH, ResultadoAuditoria.EXITO));
    lista.agregarAlFinal(crearEvento("EXCEDENTE", ModuloAuditoria.AUTH, ResultadoAuditoria.EXITO));

    assertEquals(2, lista.tamanio());
    assertEquals("RECIENTE", lista.primero().orElseThrow().getAccion());
    assertEquals("ANTIGUO", lista.ultimo().orElseThrow().getAccion());
  }

  @Test
  @DisplayName("filtrarRecientes filtra por módulo, resultado y límite")
  void testFiltrarRecientes() {
    BitacoraAuditoriaLista lista = new BitacoraAuditoriaLista(10);
    lista.agregarAlInicio(crearEvento("LOGIN_1", ModuloAuditoria.AUTH, ResultadoAuditoria.FALLO));
    lista.agregarAlInicio(crearEvento("CITA_1", ModuloAuditoria.CITAS, ResultadoAuditoria.EXITO));
    lista.agregarAlInicio(crearEvento("LOGIN_2", ModuloAuditoria.AUTH, ResultadoAuditoria.EXITO));
    lista.agregarAlInicio(crearEvento("LOGIN_3", ModuloAuditoria.AUTH, ResultadoAuditoria.FALLO));

    List<AuditoriaEvento> fallosAuth = lista.filtrarRecientes(ModuloAuditoria.AUTH, ResultadoAuditoria.FALLO, 5);
    assertEquals(2, fallosAuth.size());
    assertEquals("LOGIN_3", fallosAuth.get(0).getAccion());
    assertEquals("LOGIN_1", fallosAuth.get(1).getAccion());

    List<AuditoriaEvento> soloUno = lista.filtrarRecientes(ModuloAuditoria.AUTH, null, 1);
    assertEquals(1, soloUno.size());
    assertEquals("LOGIN_3", soloUno.get(0).getAccion());
  }

  @Test
  @DisplayName("Casos borde: capacidad inválida, nulos, límite cero y limpiar")
  void testCasosBorde() {
    assertThrows(IllegalArgumentException.class, () -> new BitacoraAuditoriaLista(0));

    BitacoraAuditoriaLista lista = new BitacoraAuditoriaLista(5);
    lista.agregarAlInicio(null);
    lista.agregarAlFinal(null);
    assertTrue(lista.estaVacia());
    assertTrue(lista.ultimos(0).isEmpty());

    lista.agregarAlInicio(crearEvento("EV", ModuloAuditoria.CITAS, ResultadoAuditoria.EXITO));
    lista.limpiar();
    assertTrue(lista.estaVacia());
    assertTrue(lista.primero().isEmpty());
    assertTrue(lista.ultimo().isEmpty());
  }

  @Test
  @DisplayName("Inserciones y lecturas concurrentes no corrompen el tamaño ni la estructura")
  void testConcurrenciaSegura() throws InterruptedException {
    BitacoraAuditoriaLista lista = new BitacoraAuditoriaLista(50);
    ExecutorService pool = Executors.newFixedThreadPool(4);
    CountDownLatch latch = new CountDownLatch(4);

    for (int t = 0; t < 4; t++) {
      final int worker = t;
      pool.submit(() -> {
        try {
          for (int i = 0; i < 100; i++) {
            lista.agregarAlInicio(crearEvento("W" + worker + "_" + i, ModuloAuditoria.CITAS, ResultadoAuditoria.EXITO));
            lista.ultimos(5);
          }
        } finally {
          latch.countDown();
        }
      });
    }

    assertTrue(latch.await(10, TimeUnit.SECONDS));
    pool.shutdownNow();
    assertEquals(50, lista.tamanio());
    assertEquals(50, lista.ultimos(100).size());
  }
}
