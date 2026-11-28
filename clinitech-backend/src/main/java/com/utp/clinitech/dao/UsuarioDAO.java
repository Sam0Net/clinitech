package com.utp.clinitech.dao;

import java.util.List; // Usado para devolver colecciones de usuarios.
import java.util.Optional; // Usado para encapsular el usuario encontrado de forma segura evitando null.
import org.springframework.data.jpa.repository.EntityGraph; // Evita consultas N+1 cargando vínculos de paciente y médico.
import org.springframework.data.jpa.repository.JpaRepository; // Usado para operaciones CRUD de persistencia sobre cuentas de usuario.
import com.utp.clinitech.model.Usuario; // Usado para representar la entidad Usuario en la base de datos.
import com.utp.clinitech.model.enums.RolUsuario; // Enum de roles de usuario.

// Repositorio de acceso a datos (DAO) para credenciales y cuentas de usuario.
public interface UsuarioDAO extends JpaRepository<Usuario, Long> {
  // Busca un usuario por su nombre de cuenta (username) ignorando mayúsculas y minúsculas.
  @EntityGraph(attributePaths = { "paciente", "medico" })
  Optional<Usuario> findByUsernameIgnoreCase(String username);

  // Comprueba si ya existe un usuario registrado con el nombre de usuario indicado.
  boolean existsByUsernameIgnoreCase(String username);

  // Comprueba si el médico ya tiene una cuenta de usuario vinculada.
  boolean existsByMedicoId(Long medicoId);

  // Comprueba si el paciente ya tiene una cuenta de usuario vinculada.
  boolean existsByPacienteId(Long pacienteId);

  // Lista todos los usuarios ordenados por ID de forma descendente precargando paciente y médico.
  @EntityGraph(attributePaths = { "paciente", "medico" })
  List<Usuario> findAllByOrderByIdDesc();

  // Lista los usuarios filtrados por rol precargando paciente y médico.
  @EntityGraph(attributePaths = { "paciente", "medico" })
  List<Usuario> findByRolOrderByIdDesc(RolUsuario rol);
}
