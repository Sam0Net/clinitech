package com.utp.clinitech.service;

import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

/**
 * Utilidad interna para sincronizar estructuras en memoria solo despues del commit SQL.
 */
final class TransactionCallbacks {

  private TransactionCallbacks() {
  }

  static void afterCommit(Runnable accion) {
    if (TransactionSynchronizationManager.isSynchronizationActive()) {
      TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
        @Override
        public void afterCommit() {
          accion.run();
        }
      });
    } else {
      accion.run();
    }
  }
}
