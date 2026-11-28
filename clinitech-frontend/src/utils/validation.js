// src/utils/validation.js

export const NAME_REGEX = /^[A-Za-zÁÉÍÓÚáéíóúÑñÜü\s'-]+$/;
export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export const USERNAME_REGEX = /^[a-zA-Z0-9._-]+$/;
export const PASSWORD_REGEX = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).+$/;

export function sanitizeDigits(value, maxLength) {
  return String(value ?? '').replace(/\D/g, '').slice(0, maxLength);
}

export function getPasswordChecks(password = '') {
  return {
    length: password.length >= 8 && password.length <= 128,
    upper: /[A-Z]/.test(password),
    lower: /[a-z]/.test(password),
    number: /\d/.test(password),
  };
}

export function validatePassword(value) {
  if (!value) return 'Ingresa una contraseña.';
  if (value.length < 8 || value.length > 128) {
    return 'La contraseña debe tener entre 8 y 128 caracteres.';
  }
  if (!PASSWORD_REGEX.test(value)) {
    return 'La contraseña debe contener al menos una letra mayúscula, una minúscula y un número.';
  }
  return '';
}

export function validateUsername(rawValue) {
  const value = typeof rawValue === 'string' ? rawValue : '';
  const trimmed = value.trim();
  if (!trimmed) return 'Ingresa un nombre de usuario.';
  if (/\s/.test(value)) return 'El usuario no puede contener espacios.';
  if (trimmed.length < 4 || trimmed.length > 50) {
    return 'Debe tener entre 4 y 50 caracteres.';
  }
  if (!USERNAME_REGEX.test(trimmed)) {
    return 'Solo letras, números, puntos, guiones y guiones bajos.';
  }
  return '';
}

export function validatePatientField(field, rawValue) {
  const value = typeof rawValue === 'string' ? rawValue : '';
  const trimmed = value.trim();

  switch (field) {
    case 'nombres':
      if (!trimmed) return 'Ingresa los nombres.';
      if (trimmed.length < 2) return 'Debe tener al menos 2 caracteres.';
      if (trimmed.length > 100) return 'No puede exceder 100 caracteres.';
      if (!NAME_REGEX.test(trimmed)) return 'Solo se permiten letras y espacios.';
      return '';

    case 'apellidos':
      if (!trimmed) return 'Ingresa los apellidos.';
      if (trimmed.length < 2) return 'Debe tener al menos 2 caracteres.';
      if (trimmed.length > 100) return 'No puede exceder 100 caracteres.';
      if (!NAME_REGEX.test(trimmed)) return 'Solo se permiten letras y espacios.';
      return '';

    case 'dni':
      if (!trimmed) return 'Ingresa el número de DNI.';
      if (!/^\d{8}$/.test(trimmed)) return 'El DNI debe tener exactamente 8 dígitos numéricos.';
      return '';

    case 'fechaNacimiento': {
      if (!trimmed) return 'Selecciona la fecha de nacimiento.';
      const [yearStr, monthStr, dayStr] = trimmed.split('-');
      const year = Number(yearStr);
      const month = Number(monthStr);
      const day = Number(dayStr);
      const parsed = new Date(year, month - 1, day);
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      if (Number.isNaN(parsed.getTime()) || year < 1900) {
        return 'Ingresa una fecha de nacimiento válida.';
      }
      if (parsed >= today) {
        return 'La fecha de nacimiento debe ser anterior a hoy.';
      }
      return '';
    }

    case 'telefono':
      if (!trimmed) return 'Ingresa el número de teléfono.';
      if (!/^\d{9}$/.test(trimmed)) return 'El teléfono debe tener exactamente 9 dígitos numéricos.';
      return '';

    case 'correo':
      if (!trimmed) return 'Ingresa el correo electrónico.';
      if (trimmed.length > 100) return 'No puede exceder 100 caracteres.';
      if (!EMAIL_REGEX.test(trimmed)) return 'Ingresa un correo electrónico válido (ej. tu@correo.com).';
      return '';

    case 'username':
      return validateUsername(value);

    case 'password':
      return validatePassword(value);

    default:
      return '';
  }
}

export function validateFields(form, fieldNames) {
  const errors = {};
  fieldNames.forEach((field) => {
    const message = validatePatientField(field, form[field]);
    if (message) {
      errors[field] = message;
    }
  });
  return errors;
}
