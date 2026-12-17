/**
 * Resuelve los enigmas generados del duelo leyendo SOLO el enunciado, como un jugador.
 * No comparte código con el SQL que los crea: los tests lo usan para comprobar que la
 * solución del servidor es correcta, y la prueba de carga, para que los robots jueguen.
 * Siempre que se puede, por simulación o fuerza bruta en lugar de con la fórmula.
 */
const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
const numbers = (text) => (text.match(/\d+/g) ?? []).map(Number);
const only = (found) => {
  if (found.length !== 1) throw new Error(`Se esperaba una solución y hay ${found.length}`);
  return found[0];
};
const cents = (text) => [...text.matchAll(/(\d+),(\d\d) €/g)].map(([, e, c]) => Number(e) * 100 + Number(c));

const SOLVERS = {
  'Los números de la tapa': (text) => {
    const s = numbers(text);
    const rules = range(2, 3).flatMap((a) => range(-10, 10).map((b) => (x) => a * x + b));
    return only(rules.filter((f) => s.slice(1).every((x, i) => x === f(s[i]))))(s.at(-1));
  },
  'Campanadas en la niebla': (text) => {
    const [seconds, bells, target] = numbers(text);
    return (seconds / (bells - 1)) * (target - 1);
  },
  'El gato del campanario': (text) => {
    const [up, slip, steps] = numbers(text);
    for (let minute = 1, at = 0; ; minute += 1) {
      at += up;
      if (at >= steps) return minute;
      at -= slip;
    }
  },
  'El expreso de medianoche': (text) => {
    const [train, speed, tunnel] = numbers(text);
    return (train + tunnel) / speed;
  },
  'Cumpleaños en la florería': (text) => {
    const [times, years] = numbers(text);
    return only(range(1, 60).filter((h) => times * h + years === 2 * (h + years)));
  },
  'La ronda del médico': (text) => {
    const [go, back] = numbers(text);
    const distance = go * back;
    return (2 * distance) / (distance / go + distance / back);
  },
  'La recepción de la alcaldesa': (text) => {
    const people = range(1, numbers(text)[0]);
    return people.flatMap((a) => people.filter((b) => b > a)).length;
  },
  'El suelo del salón': (text) => {
    const [n] = numbers(text);
    let count = 0;
    for (const size of range(1, n)) for (const x of range(0, n - 1)) for (const y of range(0, n - 1)) count += x + size <= n && y + size <= n;
    return count;
  },
  'Atajos por el barrio viejo': (text) => {
    const paths = (x, y) => (x === 0 || y === 0 ? 1 : paths(x - 1, y) + paths(x, y - 1));
    return paths(...numbers(text));
  },
  'El cambio justo': (text) => {
    const [a, b] = numbers(text);
    const payable = (n) => range(0, n).some((k) => k * a <= n && (n - k * a) % b === 0);
    return Math.max(...range(1, 200).filter((n) => !payable(n)));
  },
  'El cajón a oscuras': (text) => {
    const [colors, each, wanted] = numbers(text);
    return colors * Math.min(each, wanted - 1) + 1;
  },
  'Una nota en clave': (text) => {
    const coded = /«([A-Z]+)»/.exec(text)[1];
    const shift = numbers(text)[0] ?? 1;
    return [...coded].map((c) => String.fromCharCode(((c.charCodeAt(0) - 65 - shift + 26) % 26) + 65)).join('');
  },
  'La caja de los secretos': (_, { config }) => {
    const codes = range(0, 999).map((n) => String(n).padStart(3, '0')).filter((c) => new Set(c).size === 3);
    const marks = (clue) => [/(\d) cifras? en su sitio/, /(\d) cifras? correctas?, pero/].map((r) => Number(r.exec(clue)?.[1] ?? 0));
    return only(codes.filter((code) => config.clues.every(([guess, clue]) => {
      const [placed, misplaced] = marks(clue);
      const hits = [...guess].filter((d, i) => code[i] === d).length;
      return hits === placed && [...guess].filter((d) => code.includes(d)).length - hits === misplaced;
    })));
  },
  'El número del portal': (text) => {
    const [sum, gain] = numbers(text);
    return only(range(10, 99).filter((n) => {
      const [a, b] = String(n).split('').map(Number);
      return a + b === sum && b * 10 + a === n + gain;
    }));
  },
  'Cuentas en la tienda': (text) => {
    const [total, difference] = cents(text);
    return only(range(1, total).filter((c) => c + c + difference === total));
  },
  'El cubo de madera': (text) => {
    const [, n, faces] = numbers(text);
    const axis = range(1, n);
    const painted = (v) => Number(v === 1) + Number(v === n);
    return axis.flatMap((x) => axis.flatMap((y) => axis.map((z) => painted(x) + painted(y) + painted(z))))
      .filter((f) => f === faces).length;
  },
  'La cola del teatro': (text) => {
    const [front, back] = numbers(text);
    return only(range(1, 60).filter((total) => total - front + 1 === back));
  },
  'La cita en el almanaque': (text) => {
    const days = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
    let day = days.findIndex((d) => text.includes(`hoy es ${d}`));
    for (let i = 0; i < numbers(text)[0]; i += 1) day = day === 6 ? 0 : day + 1;
    return days[day];
  },
  'Tres testigos': (text) => {
    const lines = [...text.matchAll(/([\p{L}]+) dice: «([^»]+)»/gu)].map(([, who, says]) => ({ who, says }));
    const worlds = range(0, 7).map((w) => new Set(lines.filter((_, i) => w & (1 << i)).map((l) => l.who)));
    const isTrue = (says, honest) => {
      const named = lines.filter((l) => says.includes(l.who)).map((l) => l.who);
      return named.every((who) => honest.has(who) === says.includes('dice la verdad'));
    };
    const honest = only(worlds.filter((world) => lines.every((l) => isTrue(l.says, world) === world.has(l.who))));
    const names = [...honest];
    return { 0: 'Nadie', 1: `Solo ${names[0]}`, 2: names.join(' y '), 3: 'Los tres' }[names.length];
  },
  'Apagón en el paseo': () => '000000000',
  'Un plano hecho pedazos': () => '1,2,3,4,5,6,7,8,0',
};

export const DUEL_TITLES = Object.keys(SOLVERS);

export function solveDuelPuzzle(puzzle) {
  return String(SOLVERS[puzzle.title](puzzle.statement, puzzle));
}
