package com.utp.clinitech.exception;

import java.time.OffsetDateTime; // Usado para estampar la fecha y hora en que ocurrió el error con zona horaria.
import java.util.Map; // Usado para mapear los campos erróneos y sus respectivos mensajes de validación.
import org.slf4j.Logger; // Usado para registrar trazas de errores inesperados y conflictos en servidor.
import org.slf4j.LoggerFactory; // Fábrica de loggers SLF4J.
import org.springframework.dao.DataIntegrityViolationException; // Usado para interceptar fallos de integridad referencial o unicidad en la base de datos.
import org.springframework.http.HttpStatus; // Usado para definir los códigos numéricos de estado de respuesta HTTP.
import org.springframework.http.ResponseEntity; // Usado para estructurar la respuesta HTTP unificada de error.
import org.springframework.http.converter.HttpMessageNotReadableException; // Usado para capturar cuerpos JSON mal formados o valores inválidos.
import org.springframework.security.access.AccessDeniedException; // Usado para interceptar accesos no autorizados por falta de permisos.
import org.springframework.validation.FieldError; // Usado para extraer el nombre del campo que falló la validación.
import org.springframework.web.bind.MethodArgumentNotValidException; // Usado para capturar fallos de validación en DTOs anotados con @Valid.
import org.springframework.web.bind.MissingServletRequestParameterException; // Usado cuando falta un parámetro obligatorio en la URL.
import org.springframework.web.bind.annotation.ExceptionHandler; // Usado para declarar los métodos manejadores de cada tipo de excepción.
import org.springframework.web.bind.annotation.RestControllerAdvice; // Usado para interceptar excepciones globalmente en todos los controladores REST.
import org.springframework.web.context.request.WebRequest; // Usado para obtener la ruta o URI de la petición que generó el fallo.
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException; // Usado cuando un parámetro de ruta o query tiene formato incorrecto.

// Manejador centralizado de excepciones para uniformizar las respuestas de error JSON de la API.
@RestControllerAdvice
public class ApiExceptionHandler {
  private static final Logger log = LoggerFactory.getLogger(ApiExceptionHandler.class);

  // Captura excepciones personalizadas de negocio ApiException.
  @ExceptionHandler(ApiException.class)
  ResponseEntity<ApiError> api(ApiException ex, WebRequest request) {
    return response(ex.getStatus(), ex.getMessage(), Map.of(), request);
  }

  // Captura errores cuando fallan las validaciones de los DTOs (@Valid).
  @ExceptionHandler(MethodArgumentNotValidException.class)
  ResponseEntity<ApiError> validation(MethodArgumentNotValidException ex, WebRequest request) {
    Map<String, String> fields = ex.getBindingResult().getFieldErrors().stream()
        .collect(java.util.stream.Collectors.toMap((FieldError fe) -> fe.getField(),
            e -> e.getDefaultMessage() == null ? "Valor inválido" : e.getDefaultMessage(), (a, b) -> a));
    return response(HttpStatus.BAD_REQUEST, "La solicitud contiene campos inválidos", fields, request);
  }

  // Captura cuerpos JSON mal formados, fechas con formato inválido o enums inexistentes.
  @ExceptionHandler(HttpMessageNotReadableException.class)
  ResponseEntity<ApiError> unreadable(HttpMessageNotReadableException ex, WebRequest request) {
    log.debug("Unreadable request body on {}: {}", request.getDescription(false), ex.getMessage());
    return response(HttpStatus.BAD_REQUEST,
        "El formato de los datos enviados es inválido. Verifica fechas, números y opciones seleccionadas.",
        Map.of(), request);
  }

  // Captura errores de tipo en parámetros de URL o query string (ej. fecha inválida o ID no numérico).
  @ExceptionHandler(MethodArgumentTypeMismatchException.class)
  ResponseEntity<ApiError> typeMismatch(MethodArgumentTypeMismatchException ex, WebRequest request) {
    String paramName = ex.getName() != null ? ex.getName() : "parámetro";
    return response(HttpStatus.BAD_REQUEST,
        "El parámetro '" + paramName + "' tiene un formato inválido", Map.of(), request);
  }

  // Captura la ausencia de un parámetro obligatorio en la consulta HTTP.
  @ExceptionHandler(MissingServletRequestParameterException.class)
  ResponseEntity<ApiError> missingParam(MissingServletRequestParameterException ex, WebRequest request) {
    return response(HttpStatus.BAD_REQUEST,
        "Falta el parámetro obligatorio '" + ex.getParameterName() + "'", Map.of(), request);
  }

  // Captura conflictos de unicidad en base de datos o argumentos ilegales.
  @ExceptionHandler({ DataIntegrityViolationException.class, IllegalArgumentException.class })
  ResponseEntity<ApiError> conflict(Exception ex, WebRequest request) {
    log.warn("Data integrity or argument conflict on {}: {}", request.getDescription(false), ex.getMessage());
    return response(HttpStatus.CONFLICT, "La operación entra en conflicto con datos existentes", Map.of(), request);
  }

  // Captura denegaciones de acceso por insuficiencia de permisos de rol.
  @ExceptionHandler(AccessDeniedException.class)
  ResponseEntity<ApiError> denied(AccessDeniedException ex, WebRequest request) {
    return response(HttpStatus.FORBIDDEN, "No tienes permiso para esta operación", Map.of(), request);
  }

  // Captura cualquier otro error no previsto registrando la traza interna sin exponerla al cliente.
  @ExceptionHandler(Exception.class)
  ResponseEntity<ApiError> unexpected(Exception ex, WebRequest request) {
    log.error("Unexpected error on {}", request.getDescription(false), ex);
    return response(HttpStatus.INTERNAL_SERVER_ERROR, "Ocurrió un error inesperado", Map.of(), request);
  }

  // Construye el objeto de error normalizado ApiError con metadatos.
  private ResponseEntity<ApiError> response(HttpStatus status, String message, Map<String, String> fields,
      WebRequest request) {
    return ResponseEntity.status(status).body(new ApiError(OffsetDateTime.now(), status.value(), message,
        request.getDescription(false).replace("uri=", ""), fields));
  }

  // Estructura de datos inmutable para la respuesta estándar de error HTTP.
  public record ApiError(OffsetDateTime timestamp, int status, String message, String path,
      Map<String, String> fields) {
  }
}
