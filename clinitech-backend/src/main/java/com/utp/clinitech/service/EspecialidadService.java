package com.utp.clinitech.service;

import java.util.ArrayList;
import java.util.List; // Importa la clase List para manejar colecciones de elementos ordenados.
import java.util.Map;
import java.util.Set; // Importa la clase Set para manejar colecciones de elementos únicos.
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.boot.context.event.ApplicationReadyEvent; // Asegura sincronización tras DataInitializer.
import org.springframework.context.event.EventListener; // Escucha eventos del ciclo de vida de Spring.
import org.springframework.http.HttpStatus; // Importa la clase HttpStatus para manejar códigos de estado HTTP en las respuestas.
import org.springframework.stereotype.Service; // Marca la clase como un servicio de Spring.
import org.springframework.transaction.annotation.Transactional; // Gestiona las transacciones con la base de datos.
import com.utp.clinitech.dao.EspecialidadDAO; // Importa la interfaz DAO para acceder a la base de datos de especialidades.
import com.utp.clinitech.dto.EspecialidadGrafoResponse;
import com.utp.clinitech.dto.EspecialidadRequest; // Envia y recibe datos en JSON sin exponer la entidad de la bd.
import com.utp.clinitech.dto.EspecialidadResponse; // Envia y recibe datos en JSON sin exponer la entidad de la bd.
import com.utp.clinitech.exception.ApiException; // Importa la clase ApiException para manejar errores de la API de manera uniforme.
import com.utp.clinitech.model.Especialidad; // Importa la clase Especialidad que representa la entidad de especialidades en la bd.
import com.utp.clinitech.model.Usuario;
import com.utp.clinitech.model.enums.ModuloAuditoria;
import com.utp.clinitech.model.enums.ResultadoAuditoria;
import com.utp.clinitech.model.enums.RolUsuario; // Importa la enumeración RolUsuario para manejar roles de usuario en la aplicación.
import com.utp.clinitech.util.GrafoEspecialidades; // Importa la clase GrafoEspecialidades para manejar relaciones entre especialidades.

@Service // Anotación que indica que es un servicio de Spring.
@Transactional(readOnly = true) // Solo lectura, no modifica la base de datos.
public class EspecialidadService {
  // Dependencias inyectadas a través del constructor.
  private final EspecialidadDAO especialidades;
  private final CurrentUserService currentUser;
  private final AuditoriaService auditoria;
  private final GrafoEspecialidades grafo = new GrafoEspecialidades();

  // Constructor que recibe las dependencias necesarias para el servicio.
  public EspecialidadService(EspecialidadDAO especialidades, CurrentUserService currentUser, AuditoriaService auditoria) {
    this.especialidades = especialidades;
    this.currentUser = currentUser;
    this.auditoria = auditoria;
  }

  // Se ejecuta tras arrancar todos los ApplicationRunners (incluido DataInitializer) para poblar el grafo completo.
  @EventListener(ApplicationReadyEvent.class)
  public void inicializarGrafo() {
    grafo.limpiar();
    List<Especialidad> lista = especialidades.findByActivoTrueOrderByNombreAsc();
    for (Especialidad e : lista) {
      grafo.agregarEspecialidad(e.getId());
    }
    // Conectar Medicina General con las demás especialidades para que funcione como
    // nodo central de triaje y derivación.
    Especialidad general = lista.stream().filter(e -> e.getNombre().toLowerCase().contains("general")).findFirst()
        .orElse(null);
    if (general != null) {
      for (Especialidad e : lista) {
        if (!e.getId().equals(general.getId())) {
          grafo.relacionar(general.getId(), e.getId());
        }
      }
    }
  }

  public List<EspecialidadResponse> listar() { // Método para listar todas las especialidades activas.
    currentUser.required();
    return especialidades.findByActivoTrueOrderByNombreAsc().stream().map(ApiMapper::especialidad).toList();
  }

  public EspecialidadGrafoResponse obtenerGrafo() {
    currentUser.required();
    if (grafo.obtenerVertices().isEmpty()) {
      inicializarGrafo();
    }
    List<Especialidad> activas = especialidades.findByActivoTrueOrderByNombreAsc();
    Set<Long> idsActivos = activas.stream().map(Especialidad::getId).collect(Collectors.toSet());
    List<EspecialidadResponse> nodos = activas.stream().map(ApiMapper::especialidad).toList();
    List<EspecialidadGrafoResponse.Arista> aristas = new ArrayList<>();

    for (Especialidad esp : activas) {
      Long origenId = esp.getId();
      for (Long vecinoId : grafo.relacionadasCon(origenId)) {
        if (idsActivos.contains(vecinoId) && origenId < vecinoId) {
          aristas.add(new EspecialidadGrafoResponse.Arista(origenId, vecinoId));
        }
      }
    }
    return new EspecialidadGrafoResponse(nodos, List.copyOf(aristas));
  }

  public List<EspecialidadResponse> relacionadas(Long id) { // Obtener las especialidades relacionadas.
    currentUser.required(); // Verifica que el usuario esté autenticado.
    entidad(id); // Verifica que la especialidad con el ID proporcionado exista y esté activa.
    Set<Long> idsRelacionadas = grafo.relacionadasCon(id); // Obtiene los IDs de las especialidades relacionadas.
    return especialidades.findAllById(idsRelacionadas).stream() // Convierte en DTOs y filtra solo las activas.
        .filter(e -> e.isActivo())
        .map(ApiMapper::especialidad)
        .toList();
  }

  public List<EspecialidadResponse> rutaInterconsulta(Long origenId, Long destinoId) { // Obtiene ruta más corta.
    currentUser.required(); // Verifica que el usuario esté autenticado.
    entidad(origenId); // Verifica que la especialidad de origen exista y esté activa.
    entidad(destinoId); // Verifica que la especialidad de destino exista y esté activa.
    List<Long> rutaIds = grafo.rutaMasCorta(origenId, destinoId);
    if (rutaIds.isEmpty()) {
      return List.of();
    }
    // Carga en lote las especialidades de la ruta en una sola consulta SQL preservando el orden BFS
    Map<Long, Especialidad> porId = especialidades.findAllById(rutaIds).stream()
        .filter(Especialidad::isActivo)
        .collect(Collectors.toMap(Especialidad::getId, Function.identity()));
    return rutaIds.stream()
        .map(id -> {
          Especialidad esp = porId.get(id);
          if (esp == null) {
            throw new ApiException(HttpStatus.NOT_FOUND, "Especialidad no encontrada");
          }
          return ApiMapper.especialidad(esp);
        })
        .toList();
  }

  @Transactional
  public EspecialidadResponse crear(EspecialidadRequest request) { // Método para crear una nueva especialidad.
    Usuario actor = currentUser.required();
    currentUser.requireRole(actor, RolUsuario.ADMIN); // Verifica autenticado como ADMIN.
    String nombre = request.nombre().trim();
    if (especialidades.existsByNombreIgnoreCase(nombre)) {
      throw new ApiException(HttpStatus.CONFLICT, "Ya existe una especialidad registrada con ese nombre");
    }
    Especialidad guardada = especialidades.save(new Especialidad(nombre, request.descripcion()));

    // Conectar la nueva especialidad con el nodo central ("Medicina General") tras el commit
    List<Especialidad> activas = especialidades.findByActivoTrueOrderByNombreAsc();
    Long nuevaId = guardada.getId();
    boolean esGeneral = nombre.toLowerCase().contains("general");
    List<Long> idsActivas = activas.stream().map(Especialidad::getId).toList();
    Long generalId = activas.stream()
        .filter(e -> !e.getId().equals(nuevaId) && e.getNombre().toLowerCase().contains("general"))
        .map(Especialidad::getId)
        .findFirst()
        .orElse(null);

    Runnable actualizarGrafo = () -> {
      grafo.agregarEspecialidad(nuevaId);
      if (esGeneral) {
        for (Long otraId : idsActivas) {
          if (!otraId.equals(nuevaId)) {
            grafo.relacionar(nuevaId, otraId);
          }
        }
      } else if (generalId != null) {
        grafo.relacionar(generalId, nuevaId);
      }
    };

    TransactionCallbacks.afterCommit(actualizarGrafo);

    auditoria.registrar(actor, ModuloAuditoria.ESPECIALIDADES, "CREAR_ESPECIALIDAD", "Especialidad", guardada.getId(),
        ResultadoAuditoria.EXITO, "Especialidad creada: " + guardada.getNombre());
    return ApiMapper.especialidad(guardada);
  }

  public Especialidad entidad(Long id) { // Obtiene la entidad por ID. 
    return especialidades.findById(id).filter(e -> e.isActivo()) // Filtra solo las especialidades activas.
        .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Especialidad no encontrada")); // Lanza una excepción si no se encuentra la especialidad.
  }
}
