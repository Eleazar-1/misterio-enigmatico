/**
 * Figuras del enigma 30 como GRAFOS (vértices y trazos). De los mismos datos salen el
 * dibujo SVG y el test que comprueba que solo una se puede dibujar de un trazo.
 * Cada trazo es [a, b] (recta) o [a, b, radio] (arco de circunferencia).
 */
const polar = (radius, degrees) => [
  50 + radius * Math.cos((degrees * Math.PI) / 180),
  50 + radius * Math.sin((degrees * Math.PI) / 180),
];
const ring = (count, radius, start) => Array.from({ length: count }, (_, i) => polar(radius, start + (i * 360) / count));

// Estrella de 5 puntas: 0-4 puntas, 5-9 vértices interiores, 10 centro.
const star = [...ring(5, 42, -90), ...ring(5, 17, -54), [50, 50]];
const tips = [0, 1, 2, 3, 4];

export const EULER_FIGURES = {
  'La casita': {
    points: [[20, 90], [80, 90], [80, 42], [20, 42], [50, 10], [50, 66]],
    edges: [[0, 1], [1, 2], [2, 3], [3, 0], [3, 4], [4, 2], [0, 5], [5, 2], [1, 5], [5, 3]],
  },
  'El cuadrado con diagonales': {
    points: [[15, 85], [85, 85], [85, 15], [15, 15], [50, 50]],
    edges: [[0, 1], [1, 2], [2, 3], [3, 0], [0, 4], [4, 2], [1, 4], [4, 3]],
  },
  // Se tocan en el vértice 0; cada cuadrado lleva la diagonal que no pasa por él.
  'Los dos cuadrados': {
    points: [[50, 50], [50, 10], [10, 10], [10, 50], [50, 90], [90, 90], [90, 50]],
    edges: [[0, 1], [1, 2], [2, 3], [3, 0], [1, 3], [0, 4], [4, 5], [5, 6], [6, 0], [4, 6]],
  },
  // Lleva radios del centro a las puntas: sin ellos también saldría de un trazo.
  'La estrella en el círculo': {
    points: star,
    edges: tips.flatMap((i) => [
      [i, i + 5], [i + 5, (i + 1) % 5],  // contorno de la estrella
      [i, (i + 1) % 5, 42],              // arco exterior entre dos puntas
      [10, i],                           // radio
    ]),
  },
};

/** Vértices de los que sale un número impar de trazos (teorema de Euler). */
export function oddVertices({ points, edges }) {
  const degree = points.map(() => 0);
  for (const [a, b] of edges) {
    degree[a] += 1;
    degree[b] += 1;
  }
  return degree.flatMap((d, i) => (d % 2 === 1 ? [i] : []));
}
