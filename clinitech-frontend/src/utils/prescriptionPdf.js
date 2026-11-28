import { calculateAgeYears } from './dates';

const BRAND_PRIMARY = [0, 101, 145];
const SLATE_DARK = [15, 23, 42];
const SLATE_MUTED = [71, 85, 105];
const BORDER_LIGHT = [226, 232, 240];
const SURFACE_SOFT = [248, 250, 252];
const ROSE_TEXT = [190, 18, 60];
const ROSE_BG = [255, 241, 242];

function formatDateTime(isoDate) {
  if (!isoDate) return 'No registrada';
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return String(isoDate);
  return parsed.toLocaleString('es-PE', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

function buildVerificationCode(consulta) {
  const idPart = String(consulta?.id || 0).padStart(6, '0');
  const citaPart = String(consulta?.citaId || 0).padStart(5, '0');
  return `CT-${idPart}-${citaPart}`;
}

function buildQrPayload(consulta, paciente) {
  const patientName = paciente
    ? `${paciente.nombres || ''} ${paciente.apellidos || ''}`.trim()
    : consulta?.pacienteNombre || 'Paciente CliniTech';
  const dni = paciente?.dni || 'N/A';

  return [
    'CLINITEC-RECETA-VERIFICADA',
    `CODIGO: ${buildVerificationCode(consulta)}`,
    `CITA: #${consulta?.citaId ?? '-'}`,
    `PACIENTE: ${patientName}`,
    `DNI: ${dni}`,
    `MEDICO: ${consulta?.medicoNombre || 'Personal Clinico'}`,
    `FECHA: ${formatDateTime(consulta?.fechaAtencion)}`,
    `DX: ${(consulta?.diagnostico || '').slice(0, 90)}`,
  ].join('\n');
}

function drawHeader(doc, pageWidth, consulta) {
  doc.setFillColor(...BRAND_PRIMARY);
  doc.rect(0, 0, pageWidth, 34, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text('CliniTech', 16, 15);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text('Centro de Gestion Clinica y Asistencial', 16, 22);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('RECETA MEDICA Y RESUMEN CLINICO', pageWidth - 16, 15, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(`N. ${buildVerificationCode(consulta)}`, pageWidth - 16, 22, { align: 'right' });
  doc.text(`Emitido: ${formatDateTime(consulta?.fechaAtencion)}`, pageWidth - 16, 28, { align: 'right' });
}

function drawPatientCard(doc, marginX, contentWidth, startY, consulta, paciente) {
  const patientName = paciente
    ? `${paciente.nombres || ''} ${paciente.apellidos || ''}`.trim()
    : consulta?.pacienteNombre || 'Paciente registrado';
  const age = paciente?.fechaNacimiento ? calculateAgeYears(paciente.fechaNacimiento) : null;
  const ageText = age !== null ? `${age} anos` : 'No registrada';
  const allergies = paciente?.alergias?.trim();

  const cardHeight = allergies ? 42 : 30;
  doc.setFillColor(...SURFACE_SOFT);
  doc.setDrawColor(...BORDER_LIGHT);
  doc.roundedRect(marginX, startY, contentWidth, cardHeight, 3, 3, 'FD');

  doc.setTextColor(...BRAND_PRIMARY);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('DATOS DEL PACIENTE Y ATENCION', marginX + 5, startY + 7);

  doc.setTextColor(...SLATE_DARK);
  doc.setFontSize(10);
  doc.setFont('helvetica', 'bold');
  doc.text(patientName, marginX + 5, startY + 14);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(...SLATE_MUTED);
  doc.text(`DNI: ${paciente?.dni || 'No registrado'}   |   Edad: ${ageText}`, marginX + 5, startY + 20);
  doc.text(
    `Medico tratante: ${consulta?.medicoNombre || 'Personal Medico'}   |   Cita #${consulta?.citaId ?? '-'}`,
    marginX + 5,
    startY + 26
  );

  if (allergies) {
    doc.setFillColor(...ROSE_BG);
    doc.roundedRect(marginX + 5, startY + 30, contentWidth - 10, 8.5, 1.5, 1.5, 'F');
    doc.setTextColor(...ROSE_TEXT);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    const allergyText = doc.splitTextToSize(`ALERTA ALERGIAS: ${allergies}`, contentWidth - 16)[0];
    doc.text(allergyText, marginX + 8, startY + 35.5);
  }

  return startY + cardHeight + 8;
}

function drawClinicalBlock(doc, { marginX, contentWidth, y, title, body, highlight = false }) {
  const safeBody = (body || 'No especificado').trim();
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  const lines = doc.splitTextToSize(safeBody, contentWidth - 10);
  const blockHeight = Math.max(22, 13 + lines.length * 5.2);

  if (highlight) {
    doc.setFillColor(240, 249, 255);
    doc.setDrawColor(186, 230, 253);
  } else {
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(...BORDER_LIGHT);
  }
  doc.roundedRect(marginX, y, contentWidth, blockHeight, 3, 3, 'FD');

  doc.setTextColor(...BRAND_PRIMARY);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text(title.toUpperCase(), marginX + 5, y + 7);

  doc.setTextColor(...SLATE_DARK);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(lines, marginX + 5, y + 14);

  return y + blockHeight + 7;
}

function drawVerificationFooter(doc, pageWidth, pageHeight, marginX, consulta, qrDataUrl) {
  const footerTop = Math.max(pageHeight - 58, 225);

  doc.setDrawColor(...BORDER_LIGHT);
  doc.line(marginX, footerTop, pageWidth - marginX, footerTop);

  // Codigo QR verificador a la izquierda
  doc.addImage(qrDataUrl, 'PNG', marginX, footerTop + 5, 32, 32);

  doc.setTextColor(...SLATE_DARK);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('Verificacion digital QR', marginX + 36, footerTop + 12);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(...SLATE_MUTED);
  doc.text(`Codigo: ${buildVerificationCode(consulta)}`, marginX + 36, footerTop + 18);
  doc.text('Escanea para validar los datos de', marginX + 36, footerTop + 23.5);
  doc.text('esta receta emitida en CliniTech.', marginX + 36, footerTop + 28.5);

  // Linea de firma del medico a la derecha
  const sigRight = pageWidth - marginX;
  const sigLeft = sigRight - 64;
  doc.setDrawColor(...SLATE_MUTED);
  doc.line(sigLeft, footerTop + 27, sigRight, footerTop + 27);

  doc.setTextColor(...SLATE_DARK);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text(consulta?.medicoNombre || 'Medico Tratante', (sigLeft + sigRight) / 2, footerTop + 32.5, {
    align: 'center',
  });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(...SLATE_MUTED);
  doc.text('Firma y sello profesional', (sigLeft + sigRight) / 2, footerTop + 37.5, {
    align: 'center',
  });

  doc.setFontSize(7.5);
  doc.setTextColor(148, 163, 184);
  doc.text(
    'Documento generado electronicamente por CliniTech. Conserve esta receta para su seguimiento clinico.',
    pageWidth / 2,
    pageHeight - 8,
    { align: 'center' }
  );
}

export async function downloadPrescriptionPdf({ consulta, paciente = null }) {
  if (!consulta) {
    throw new Error('No hay datos de la consulta para generar la receta.');
  }

  const [{ jsPDF }, QRCode] = await Promise.all([
    import('jspdf'),
    import('qrcode'),
  ]);

  const qrPayload = buildQrPayload(consulta, paciente);
  const qrDataUrl = await QRCode.toDataURL(qrPayload, {
    width: 240,
    margin: 1,
    color: {
      dark: '#0f172a',
      light: '#ffffff',
    },
  });

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 16;
  const contentWidth = pageWidth - marginX * 2;

  drawHeader(doc, pageWidth, consulta);

  let cursorY = 42;
  cursorY = drawPatientCard(doc, marginX, contentWidth, cursorY, consulta, paciente);
  cursorY = drawClinicalBlock(doc, {
    marginX,
    contentWidth,
    y: cursorY,
    title: 'Diagnostico Clinico',
    body: consulta.diagnostico,
  });
  cursorY = drawClinicalBlock(doc, {
    marginX,
    contentWidth,
    y: cursorY,
    title: 'Tratamiento y Prescripcion Medica (Rp/)',
    body: consulta.tratamiento,
    highlight: true,
  });

  if (consulta.observaciones?.trim()) {
    drawClinicalBlock(doc, {
      marginX,
      contentWidth,
      y: cursorY,
      title: 'Indicaciones y Observaciones Adicionales',
      body: consulta.observaciones,
    });
  }

  drawVerificationFooter(doc, pageWidth, pageHeight, marginX, consulta, qrDataUrl);

  const safeId = consulta.id || consulta.citaId || Date.now();
  doc.save(`Receta-CliniTech-${safeId}.pdf`);
}
