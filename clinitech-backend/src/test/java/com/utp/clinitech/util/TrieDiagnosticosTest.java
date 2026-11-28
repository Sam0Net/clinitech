package com.utp.clinitech.util;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import com.utp.clinitech.dto.DiagnosticoCie10Response;

class TrieDiagnosticosTest {

  private TrieDiagnosticos trie;

  @BeforeEach
  void setUp() {
    trie = new TrieDiagnosticos();
    trie.insertar(new DiagnosticoCie10Response("J00", "Rinofaringitis aguda", "Medicina General"));
    trie.insertar(new DiagnosticoCie10Response("J02.9", "Faringitis aguda, no especificada", "Medicina General"));
    trie.insertar(new DiagnosticoCie10Response("I10", "Hipertension esencial (primaria)", "Cardiologia"));
    trie.insertar(new DiagnosticoCie10Response("L20.9", "Dermatitis atopica, no especificada", "Dermatologia"));
    trie.insertar(new DiagnosticoCie10Response("S52.5", "Fractura de la epifisis inferior del radio", "Traumatologia"));
  }

  @Test
  void buscaPorPrefijoDeCodigoCie10() {
    List<DiagnosticoCie10Response> resultados = trie.buscarPorPrefijo("J0", 10);

    assertEquals(2, resultados.size());
    assertEquals("J00", resultados.get(0).codigo());
    assertEquals("J02.9", resultados.get(1).codigo());
  }

  @Test
  void buscaPorPrefijoDePalabraIgnorandoTildesYMayusculas() {
    List<DiagnosticoCie10Response> resultados = trie.buscarPorPrefijo("Hipertensión", 5);

    assertEquals(1, resultados.size());
    assertEquals("I10", resultados.get(0).codigo());
  }

  @Test
  void intersectaMultiplesTerminosDeBusqueda() {
    List<DiagnosticoCie10Response> resultados = trie.buscarPorPrefijo("faring aguda", 5);

    assertEquals(1, resultados.size());
    assertEquals("J02.9", resultados.get(0).codigo());
  }

  @Test
  void respetaLimiteDeResultados() {
    List<DiagnosticoCie10Response> resultados = trie.buscarPorPrefijo("", 2);

    assertEquals(2, resultados.size());
  }

  @Test
  void retornaListaVaciaSiNoHayCoincidencias() {
    List<DiagnosticoCie10Response> resultados = trie.buscarPorPrefijo("xyz999", 5);

    assertTrue(resultados.isEmpty());
  }

  @Test
  void rechazaEntradaInvalida() {
    assertThrows(IllegalArgumentException.class, () -> trie.insertar(null));
  }
}
