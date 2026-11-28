package com.utp.clinitech.util;

import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.locks.ReentrantReadWriteLock;
import com.utp.clinitech.model.AuditoriaEvento;
import com.utp.clinitech.model.enums.ModuloAuditoria;
import com.utp.clinitech.model.enums.ResultadoAuditoria;

// Lista Doblemente Enlazada acotada y thread-safe para mantener los eventos de auditoría más recientes en memoria.
// Inserción al frente O(1), evicción del más antiguo al final O(1) y consulta de últimos k eventos O(k).
public class BitacoraAuditoriaLista {

  public static final int CAPACIDAD_POR_DEFECTO = 500;

  private static final class Nodo {
    final AuditoriaEvento dato;
    Nodo anterior;
    Nodo siguiente;

    Nodo(AuditoriaEvento dato) {
      this.dato = dato;
    }
  }

  private final int capacidadMaxima;
  private final ReentrantReadWriteLock lock = new ReentrantReadWriteLock();
  private Nodo cabeza;
  private Nodo cola;
  private int tamanio;

  public BitacoraAuditoriaLista() {
    this(CAPACIDAD_POR_DEFECTO);
  }

  public BitacoraAuditoriaLista(int capacidadMaxima) {
    if (capacidadMaxima <= 0) {
      throw new IllegalArgumentException("La capacidad máxima debe ser mayor a cero");
    }
    this.capacidadMaxima = capacidadMaxima;
  }

  // Inserta el evento más reciente en la cabeza en tiempo O(1) y evicta el más antiguo si supera la capacidad.
  public void agregarAlInicio(AuditoriaEvento evento) {
    if (evento == null) {
      return;
    }
    lock.writeLock().lock();
    try {
      Nodo nuevo = new Nodo(evento);
      if (cabeza == null) {
        cabeza = nuevo;
        cola = nuevo;
      } else {
        nuevo.siguiente = cabeza;
        cabeza.anterior = nuevo;
        cabeza = nuevo;
      }
      tamanio++;
      if (tamanio > capacidadMaxima) {
        evictarUltimo();
      }
    } finally {
      lock.writeLock().unlock();
    }
  }

  // Inserta un evento al final en tiempo O(1) mientras exista espacio disponible (útil al precargar ordenados DESC).
  public void agregarAlFinal(AuditoriaEvento evento) {
    if (evento == null) {
      return;
    }
    lock.writeLock().lock();
    try {
      if (tamanio >= capacidadMaxima) {
        return;
      }
      Nodo nuevo = new Nodo(evento);
      if (cola == null) {
        cabeza = nuevo;
        cola = nuevo;
      } else {
        cola.siguiente = nuevo;
        nuevo.anterior = cola;
        cola = nuevo;
      }
      tamanio++;
    } finally {
      lock.writeLock().unlock();
    }
  }

  // Retorna los k eventos más recientes recorriendo desde la cabeza en tiempo O(k).
  public List<AuditoriaEvento> ultimos(int limite) {
    if (limite <= 0) {
      return List.of();
    }
    lock.readLock().lock();
    try {
      int cantidad = Math.min(limite, tamanio);
      List<AuditoriaEvento> resultado = new ArrayList<>(cantidad);
      Nodo actual = cabeza;
      while (actual != null && resultado.size() < cantidad) {
        resultado.add(actual.dato);
        actual = actual.siguiente;
      }
      return List.copyOf(resultado);
    } finally {
      lock.readLock().unlock();
    }
  }

  // Filtra eventos recientes en memoria por módulo y/o resultado deteniéndose al alcanzar el límite solicitado.
  public List<AuditoriaEvento> filtrarRecientes(ModuloAuditoria modulo, ResultadoAuditoria resultado, int limite) {
    if (limite <= 0) {
      return List.of();
    }
    lock.readLock().lock();
    try {
      List<AuditoriaEvento> encontrados = new ArrayList<>();
      Nodo actual = cabeza;
      while (actual != null && encontrados.size() < limite) {
        AuditoriaEvento ev = actual.dato;
        boolean coincideModulo = (modulo == null || ev.getModulo() == modulo);
        boolean coincideResultado = (resultado == null || ev.getResultado() == resultado);
        if (coincideModulo && coincideResultado) {
          encontrados.add(ev);
        }
        actual = actual.siguiente;
      }
      return List.copyOf(encontrados);
    } finally {
      lock.readLock().unlock();
    }
  }

  public Optional<AuditoriaEvento> primero() {
    lock.readLock().lock();
    try {
      return cabeza == null ? Optional.empty() : Optional.of(cabeza.dato);
    } finally {
      lock.readLock().unlock();
    }
  }

  public Optional<AuditoriaEvento> ultimo() {
    lock.readLock().lock();
    try {
      return cola == null ? Optional.empty() : Optional.of(cola.dato);
    } finally {
      lock.readLock().unlock();
    }
  }

  public int tamanio() {
    lock.readLock().lock();
    try {
      return tamanio;
    } finally {
      lock.readLock().unlock();
    }
  }

  public int capacidadMaxima() {
    return capacidadMaxima;
  }

  public boolean estaVacia() {
    return tamanio() == 0;
  }

  public void limpiar() {
    lock.writeLock().lock();
    try {
      cabeza = null;
      cola = null;
      tamanio = 0;
    } finally {
      lock.writeLock().unlock();
    }
  }

  private void evictarUltimo() {
    if (cola == null) {
      return;
    }
    if (cabeza == cola) {
      cabeza = null;
      cola = null;
    } else {
      cola = cola.anterior;
      cola.siguiente = null;
    }
    tamanio--;
  }
}
