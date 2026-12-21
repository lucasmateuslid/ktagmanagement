'use strict';

/** "joao.silva@empresa.com.br" -> "jo*****@empresa.com.br": mostra ao cliente para onde a cobrança foi, sem expor o endereço inteiro. */
function maskEmail(email) {
  const value = String(email || '').trim();
  const at = value.indexOf('@');
  if (at < 1) return '';
  const local = value.slice(0, at);
  const visible = local.slice(0, Math.min(2, Math.max(1, local.length - 1)));
  return `${visible}${'*'.repeat(Math.max(3, local.length - visible.length))}${value.slice(at)}`;
}

/** Só faturas ainda em aberto geram Pix; paga, cancelada ou reembolsada não. */
function isPayableStatus(status) {
  return status === 'PENDING' || status === 'OVERDUE';
}

/**
 * Cooldown simples em memória: devolve os segundos que faltam (0 = liberado) e registra a tentativa
 * quando liberada. `store` é um Map; `now` é injetável para teste.
 */
function takeCooldown(store, key, windowMs, now = Date.now()) {
  if (store.has(key)) {
    const remaining = store.get(key) + windowMs - now;
    if (remaining > 0) return Math.ceil(remaining / 1000);
  }
  store.set(key, now);
  return 0;
}

module.exports = { maskEmail, isPayableStatus, takeCooldown };
