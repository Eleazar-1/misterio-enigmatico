/** Entero aleatorio en [0, max). El generador se inyecta para que los tests sean deterministas. */
export const randomInt = (max, random) => Math.floor(random() * max);

/** Barajado de Fisher-Yates sobre una copia. */
export function shuffled(items, random = Math.random) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = randomInt(i + 1, random);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}
