package com.utp.clinitech.util;

import java.text.Normalizer;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.concurrent.locks.ReentrantReadWriteLock;
import com.utp.clinitech.dto.DiagnosticoCie10Response;

/**
 * Arbol de prefijos (Trie) thread-safe para autocompletado rapido de diagnosticos CIE-10 en O(L + k).
 * Indexa cada diagnostico por su codigo (ej. "J02.9") y por cada palabra de su descripcion/categoria.
 */
public class TrieDiagnosticos {

  private static final class NodoTrie {
    private final Map<Character, NodoTrie> hijos = new TreeMap<>();
    private final List<DiagnosticoCie10Response> entradas = new ArrayList<>();
  }

  private final ReentrantReadWriteLock rwLock = new ReentrantReadWriteLock();
  private final NodoTrie raiz = new NodoTrie();
  private final List<DiagnosticoCie10Response> catalogo = new ArrayList<>();

  public void insertar(DiagnosticoCie10Response diagnostico) {
    if (diagnostico == null || diagnostico.codigo() == null || diagnostico.descripcion() == null) {
      throw new IllegalArgumentException("El diagnostico CIE-10 debe tener codigo y descripcion");
    }
    rwLock.writeLock().lock();
    try {
      catalogo.add(diagnostico);

      Set<String> tokens = extraerTokens(diagnostico);
      for (String token : tokens) {
        insertarClave(token, diagnostico);
      }
    } finally {
      rwLock.writeLock().unlock();
    }
  }

  public List<DiagnosticoCie10Response> buscarPorPrefijo(String consulta, int limite) {
    int maxResultados = Math.max(1, Math.min(limite, 50));
    String textoNormalizado = normalizar(consulta);

    rwLock.readLock().lock();
    try {
      if (textoNormalizado.isEmpty()) {
        return catalogo.stream().limit(maxResultados).toList();
      }

      String[] terminos = textoNormalizado.split("\\s+");
      Map<String, DiagnosticoCie10Response> interseccion = null;

      for (String termino : terminos) {
        if (termino.isEmpty()) {
          continue;
        }
        Map<String, DiagnosticoCie10Response> coincidenciasTermino = buscarUnTermino(termino);
        if (interseccion == null) {
          interseccion = coincidenciasTermino;
        } else {
          interseccion.keySet().retainAll(coincidenciasTermino.keySet());
        }
        if (interseccion.isEmpty()) {
          return List.of();
        }
      }

      if (interseccion == null || interseccion.isEmpty()) {
        return List.of();
      }

      String primerTermino = terminos[0];
      return interseccion.values().stream()
          .sorted(Comparator
              .comparingInt((DiagnosticoCie10Response d) -> prioridadCoincidencia(d, primerTermino))
              .thenComparing(DiagnosticoCie10Response::codigo))
          .limit(maxResultados)
          .toList();
    } finally {
      rwLock.readLock().unlock();
    }
  }

  public int totalCatalogo() {
    rwLock.readLock().lock();
    try {
      return catalogo.size();
    } finally {
      rwLock.readLock().unlock();
    }
  }

  private void insertarClave(String clave, DiagnosticoCie10Response diagnostico) {
    NodoTrie actual = raiz;
    for (int i = 0; i < clave.length(); i++) {
      char ch = clave.charAt(i);
      actual = actual.hijos.computeIfAbsent(ch, ignored -> new NodoTrie());
    }
    if (!actual.entradas.contains(diagnostico)) {
      actual.entradas.add(diagnostico);
    }
  }

  private Map<String, DiagnosticoCie10Response> buscarUnTermino(String prefijo) {
    NodoTrie actual = raiz;
    for (int i = 0; i < prefijo.length(); i++) {
      actual = actual.hijos.get(prefijo.charAt(i));
      if (actual == null) {
        return new LinkedHashMap<>();
      }
    }
    Map<String, DiagnosticoCie10Response> encontrados = new LinkedHashMap<>();
    recolectarSubarbol(actual, encontrados);
    return encontrados;
  }

  private void recolectarSubarbol(NodoTrie nodo, Map<String, DiagnosticoCie10Response> acumulador) {
    for (DiagnosticoCie10Response entrada : nodo.entradas) {
      acumulador.putIfAbsent(entrada.codigo(), entrada);
    }
    for (NodoTrie hijo : nodo.hijos.values()) {
      recolectarSubarbol(hijo, acumulador);
    }
  }

  private int prioridadCoincidencia(DiagnosticoCie10Response diagnostico, String termino) {
    String codigoNorm = normalizar(diagnostico.codigo());
    if (codigoNorm.equals(termino)) {
      return 0;
    }
    if (codigoNorm.startsWith(termino)) {
      return 1;
    }
    if (normalizar(diagnostico.descripcion()).startsWith(termino)) {
      return 2;
    }
    return 3;
  }

  private Set<String> extraerTokens(DiagnosticoCie10Response diagnostico) {
    Set<String> tokens = new LinkedHashSet<>();
    String codigoNorm = normalizar(diagnostico.codigo());
    if (!codigoNorm.isEmpty()) {
      tokens.add(codigoNorm);
      tokens.add(codigoNorm.replace(".", ""));
    }
    agregarPalabras(tokens, diagnostico.descripcion());
    agregarPalabras(tokens, diagnostico.categoria());
    return tokens;
  }

  private void agregarPalabras(Set<String> destino, String texto) {
    String norm = normalizar(texto);
    if (norm.isEmpty()) {
      return;
    }
    for (String palabra : norm.split("[^a-z0-9]+")) {
      if (palabra.length() >= 2) {
        destino.add(palabra);
      }
    }
  }

  static String normalizar(String texto) {
    if (texto == null) {
      return "";
    }
    String sinTildes = Normalizer.normalize(texto, Normalizer.Form.NFD)
        .replaceAll("\\p{M}+", "");
    return sinTildes.toLowerCase(Locale.ROOT).trim();
  }
}
