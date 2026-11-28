package com.utp.clinitech.service;

import java.util.List;
import org.springframework.stereotype.Service;
import com.utp.clinitech.dto.DiagnosticoCie10Response;
import com.utp.clinitech.util.TrieDiagnosticos;

@Service
public class Cie10CatalogService {

  private final CurrentUserService currentUser;
  private final TrieDiagnosticos trie = new TrieDiagnosticos();

  public Cie10CatalogService(CurrentUserService currentUser) {
    this.currentUser = currentUser;
    cargarCatalogoInicial();
  }

  public List<DiagnosticoCie10Response> buscar(String prefijo, int limite) {
    currentUser.required();
    return trie.buscarPorPrefijo(prefijo, limite);
  }

  private void cargarCatalogoInicial() {
    List<DiagnosticoCie10Response> entradas = List.of(
        // Medicina General
        new DiagnosticoCie10Response("J00", "Rinofaringitis aguda (resfriado comun)", "Medicina General"),
        new DiagnosticoCie10Response("J02.9", "Faringitis aguda, no especificada", "Medicina General"),
        new DiagnosticoCie10Response("J03.9", "Amigdalitis aguda, no especificada", "Medicina General"),
        new DiagnosticoCie10Response("J06.9", "Infeccion aguda de las vias respiratorias superiores", "Medicina General"),
        new DiagnosticoCie10Response("J18.9", "Neumonia, organismo no especificado", "Medicina General"),
        new DiagnosticoCie10Response("J20.9", "Bronquitis aguda, no especificada", "Medicina General"),
        new DiagnosticoCie10Response("J45.9", "Asma, no especificada", "Medicina General"),
        new DiagnosticoCie10Response("A09", "Diarrea y gastroenteritis de presunto origen infeccioso", "Medicina General"),
        new DiagnosticoCie10Response("K29.7", "Gastritis, no especificada", "Medicina General"),
        new DiagnosticoCie10Response("K21.9", "Enfermedad por reflujo gastroesofagico sin esofagitis", "Medicina General"),
        new DiagnosticoCie10Response("N39.0", "Infeccion de vias urinarias, sitio no especificado", "Medicina General"),
        new DiagnosticoCie10Response("E11.9", "Diabetes mellitus tipo 2 sin complicaciones", "Medicina General"),
        new DiagnosticoCie10Response("R50.9", "Fiebre, no especificada", "Medicina General"),
        new DiagnosticoCie10Response("R51", "Cefalea", "Medicina General"),
        new DiagnosticoCie10Response("G43.9", "Migrana, no especificada", "Medicina General"),
        new DiagnosticoCie10Response("D50.9", "Anemia por deficiencia de hierro, sin especificacion", "Medicina General"),

        // Cardiologia
        new DiagnosticoCie10Response("I10", "Hipertension esencial (primaria)", "Cardiologia"),
        new DiagnosticoCie10Response("I20.9", "Angina de pecho, no especificada", "Cardiologia"),
        new DiagnosticoCie10Response("I25.1", "Enfermedad aterosclerotica del corazon", "Cardiologia"),
        new DiagnosticoCie10Response("I47.1", "Taquicardia supraventricular", "Cardiologia"),
        new DiagnosticoCie10Response("I48.9", "Fibrilacion y aleteo auricular, no especificados", "Cardiologia"),
        new DiagnosticoCie10Response("I49.9", "Arritmia cardiaca, no especificada", "Cardiologia"),
        new DiagnosticoCie10Response("I50.9", "Insuficiencia cardiaca, no especificada", "Cardiologia"),
        new DiagnosticoCie10Response("R00.0", "Taquicardia, no especificada", "Cardiologia"),
        new DiagnosticoCie10Response("R00.2", "Palpitaciones", "Cardiologia"),
        new DiagnosticoCie10Response("R07.4", "Dolor en el pecho, no especificado", "Cardiologia"),
        new DiagnosticoCie10Response("E78.5", "Hiperlipidemia, no especificada", "Cardiologia"),

        // Pediatria
        new DiagnosticoCie10Response("J04.0", "Laringitis aguda", "Pediatria"),
        new DiagnosticoCie10Response("J21.9", "Bronquiolitis aguda, no especificada", "Pediatria"),
        new DiagnosticoCie10Response("H66.9", "Otitis media supurativa y no especificada", "Pediatria"),
        new DiagnosticoCie10Response("B01.9", "Varicela sin complicaciones", "Pediatria"),
        new DiagnosticoCie10Response("B08.4", "Estomatitis vesicular enterovirica (mano-pie-boca)", "Pediatria"),
        new DiagnosticoCie10Response("R11", "Nausea y vomito", "Pediatria"),
        new DiagnosticoCie10Response("Z00.1", "Control de salud de rutina del nino", "Pediatria"),
        new DiagnosticoCie10Response("E46", "Desnutricion proteicocalorica, no especificada", "Pediatria"),

        // Dermatologia
        new DiagnosticoCie10Response("L20.9", "Dermatitis atopica, no especificada", "Dermatologia"),
        new DiagnosticoCie10Response("L23.9", "Dermatitis alergica de contacto, causa no especificada", "Dermatologia"),
        new DiagnosticoCie10Response("L30.9", "Dermatitis, no especificada", "Dermatologia"),
        new DiagnosticoCie10Response("L40.0", "Psoriasis vulgar", "Dermatologia"),
        new DiagnosticoCie10Response("L50.9", "Urticaria, no especificada", "Dermatologia"),
        new DiagnosticoCie10Response("L70.0", "Acne vulgar", "Dermatologia"),
        new DiagnosticoCie10Response("B35.3", "Tina del pie (pie de atleta)", "Dermatologia"),
        new DiagnosticoCie10Response("B35.4", "Tina del cuerpo (dermatofitosis)", "Dermatologia"),
        new DiagnosticoCie10Response("L01.0", "Impetigo", "Dermatologia"),
        new DiagnosticoCie10Response("L03.9", "Celulitis de sitio no especificado", "Dermatologia"),

        // Traumatologia
        new DiagnosticoCie10Response("S52.5", "Fractura de la epifisis inferior del radio", "Traumatologia"),
        new DiagnosticoCie10Response("S42.0", "Fractura de la clavicula", "Traumatologia"),
        new DiagnosticoCie10Response("S82.8", "Fractura de otras partes de la pierna y tobillo", "Traumatologia"),
        new DiagnosticoCie10Response("S93.4", "Esguince y torcedura de tobillo", "Traumatologia"),
        new DiagnosticoCie10Response("S83.6", "Esguince y torcedura de rodilla", "Traumatologia"),
        new DiagnosticoCie10Response("M54.5", "Lumbago no especificado (lumbalgia)", "Traumatologia"),
        new DiagnosticoCie10Response("M54.2", "Cervicalgia", "Traumatologia"),
        new DiagnosticoCie10Response("M75.1", "Sindrome del manguito rotador", "Traumatologia"),
        new DiagnosticoCie10Response("M77.1", "Epicondilitis lateral (codo de tenista)", "Traumatologia"),
        new DiagnosticoCie10Response("M17.9", "Gonartrosis (artrosis de rodilla), no especificada", "Traumatologia"),
        new DiagnosticoCie10Response("S61.9", "Herida de muneca y mano, parte no especificada", "Traumatologia")
    );

    entradas.forEach(trie::insertar);
  }
}
