/** Traduce los códigos de error del servidor a frases para el jugador. */
const MESSAGES = {
  network_error: 'No hay conexión con Villabruma. Comprueba tu red e inténtalo de nuevo.',
  no_session: 'Tu sesión ha caducado. Vuelve a entrar.',
  not_authenticated: 'Tu sesión ha caducado. Vuelve a entrar.',
  invalid_credentials: 'El correo o la contraseña no son correctos.',
  email_not_confirmed: 'Antes tienes que confirmar tu correo: te hemos enviado un enlace.',
  user_already_exists: 'Ya hay un detective con ese correo. Prueba a entrar.',
  weak_password: 'La contraseña es demasiado débil: usa al menos 6 caracteres.',
  email_address_invalid: 'Ese correo no es válido.',
  validation_failed: 'Revisa el correo y la contraseña.',
  over_email_send_rate_limit: 'Se han enviado demasiados correos. Espera unos minutos.',
  over_request_rate_limit: 'Demasiados intentos seguidos. Espera un momento.',
  game_not_found: 'No existe ninguna sala con ese código.',
  invalid_minutes: 'La duración tiene que estar entre 2 y 20 minutos.',
  room_full: 'Esa sala ya está completa o la partida ha empezado.',
  not_a_player: 'No participas en esta partida.',
  only_host: 'Solo el anfitrión puede empezar.',
  not_ready: 'Faltan jugadores por marcar «Listo».',
  chapter_locked: 'Este capítulo sigue cerrado: resuelve 7 enigmas del anterior.',
  not_enough_candles: 'No te quedan velas suficientes para esa pista.',
};

export const errorMessage = (error) =>
  MESSAGES[error.code] ?? (error.status >= 500
    ? 'El servidor no responde ahora mismo. Inténtalo en un momento.'
    : 'Algo ha salido mal. Inténtalo de nuevo.');

/** Por qué no se ha aceptado una jugada (campo "reason" de submit_answer). */
export const MOVE_REASONS = {
  taken: 'El rival se te ha adelantado: la casilla ya tiene dueño.',
  own: 'Esa casilla ya es tuya.',
  base: 'La casa inicial del rival no se puede robar.',
  fused: 'Las casillas fusionadas son inexpugnables.',
  not_adjacent: 'Solo puedes ir a casillas que toquen tu territorio.',
  locked: 'Casilla bloqueada: espera a que acabe la cuenta atrás.',
  finished: 'La partida ha terminado.',
  invalid: 'Esa casilla no existe.',
};
