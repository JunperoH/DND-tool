import DiceBox from '@3d-dice/dice-box-threejs';

const tray = document.querySelector('#tray');
const scene = document.querySelector('#dice');
const hexRatio = Math.sqrt(3) / 2;
const rimScale = 0.95;
const validSides = new Set([4, 6, 8, 10, 12, 20, 100]);
const send = (event) => {
  window.chrome?.webview?.postMessage(event);
  window.DndDice?.post(event);
};
let box;
let current = 0;

// Android WebView can stop sending vsync callbacks while its transparent
// canvas is idle. Keep the simulation moving until vsync resumes.
if (window.DndDice) {
  Object.assign(tray.style, { right: 'auto', bottom: 'auto', width: '64px', height: '64px' });
  const nativeFrame = window.requestAnimationFrame.bind(window);
  const cancelFrame = window.cancelAnimationFrame.bind(window);
  window.requestAnimationFrame = (callback) => {
    const frame = nativeFrame(time => {
      clearTimeout(timer);
      callback(time);
    });
    const timer = setTimeout(() => {
      cancelFrame(frame);
      callback(performance.now());
    }, 42);
    return frame;
  };
}

const initialized = (async () => {
  const renderer = new DiceBox('#dice', {
    sounds: false,
    shadows: true,
    baseScale: 90,
    strength: 1.24,
    iterationLimit: 320,
    color_spotlight: 0xffecd4,
    light_intensity: 0.88,
    theme_material: 'plastic',
    theme_customColorset: {
      foreground: '#fff3d6',
      background: '#82572d',
      outline: '#3d2817',
      edge: '#aa7949',
      texture: 'none',
      material: 'plastic',
    },
  });

  // Each resize recreates the floor and walls. Apply the same material settings
  // to the new contacts and release the materials for the replaced walls.
  const makeWorldBox = renderer.makeWorldBox.bind(renderer);
  const startClickThrow = renderer.startClickThrow.bind(renderer);
  const animateThrow = renderer.animateThrow.bind(renderer);
  renderer.animateThrow = (thread, callback) => {
    if (renderer.running === thread) animateThrow(thread, callback);
  };
  let contacts = [];
  let extraWalls = [];
  let radius;
  // The host sizes the viewport just before each new roll. The library's
  // debounced listener would otherwise rebuild the walls mid-throw.
  renderer.resizeWorld = () => {};
  renderer.makeWorldBox = () => {
    for (const contact of contacts) renderer.world.removeContactMaterial(contact);
    for (const wall of extraWalls) renderer.world.removeBody(wall);
    const start = renderer.world.contactmaterials.length;
    makeWorldBox();
    contacts = renderer.world.contactmaterials.slice(start);
    const [floor, rim, dice] = contacts;
    Object.assign(floor, { restitution: 0.52, friction: 0.48 });
    Object.assign(rim, { restitution: 0.85, friction: 0.25 });
    Object.assign(dice, { restitution: 0.66, friction: 0.38 });

    const { topWall, bottomWall, leftWall, rightWall } = renderer.box_body;
    const Wall = topWall.constructor;
    const Plane = topWall.shapes[0].constructor;
    const Vector = topWall.position.constructor;
    const up = new Vector(0, 0, 1);
    extraWalls = Array.from({ length: 2 }, () => new Wall({
      mass: 0, allowSleep: false, shape: new Plane(), material: topWall.material,
    }));
    const walls = [topWall, bottomWall, leftWall, rightWall, ...extraWalls];
    const { containerWidth, containerHeight } = renderer.display;
    radius = Math.min(containerWidth, containerHeight / hexRatio) * rimScale;
    const half = radius / 2;
    const height = radius * hexRatio;
    const vertices = [
      [radius, 0], [half, height], [-half, height],
      [-radius, 0], [-half, -height], [half, -height],
    ];
    // Each plane's outward-from-surface normal points into the tray.
    walls.forEach((wall, i) => {
      const [x, y] = vertices[i];
      const [nextX, nextY] = vertices[(i + 1) % vertices.length];
      wall.position.set(x, y, 0);
      wall.quaternion.setFromVectors(up, new Vector((y - nextY) / radius, (nextX - x) / radius, 0));
      wall.aabbNeedsUpdate = true;
    });
    for (const wall of extraWalls) renderer.world.addBody(wall);
  };
  renderer.startClickThrow = (input) => {
    const volley = startClickThrow(input);
    // The library launches from a rectangle. Leave room for each die's body
    // inside the hexagon before its first physics step.
    const launchRadius = radius * 0.77;
    for (const { pos } of volley.vectors) {
      const y = Math.abs(pos.y);
      const scale = Math.max(1, y / (launchRadius * hexRatio),
        (Math.abs(pos.x) + y / (hexRatio * 2)) / launchRadius);
      pos.x /= scale;
      pos.y /= scale;
    }
    return volley;
  };
  await renderer.initialize();
  box = renderer;
  scene.firstElementChild.addEventListener('webglcontextlost', () => {
    send(current ? `error:${current}` : 'unavailable');
  });
  send('ready');
})().catch(error => {
  console.warn('Dice Box initialization failed', error);
  send('unavailable');
});

function notation(dice) {
  const groups = new Map();
  let count = 0;
  const add = (sides, value) => {
    if (!groups.has(sides)) groups.set(sides, []);
    groups.get(sides).push(value);
    count++;
  };
  for (const { sides, value } of dice) {
    if (!validSides.has(sides) || !Number.isInteger(value) || value < 1 || value > sides) continue;
    if (count + (sides === 100 ? 2 : 1) > 5) break;
    if (sides === 100) {
      add(100, Math.floor((value % 100) / 10) * 10 || 100);
      add(10, value % 10 || 10);
    } else {
      add(sides, value);
    }
  }
  if (!count) return null;
  const terms = [...groups].map(([sides, values]) => `${values.length}d${sides}`);
  const expected = [...groups].flatMap(([sides, values]) => values.map(value => ({ sides, value })));
  return { input: `${terms.join('+')}@${expected.map(die => die.value).join(',')}`, expected };
}

let width = 0;
let height = 0;
window.dndRoll = async ({ id, dice, effect, bounds }) => {
  current = id;
  if (bounds) {
    const ratio = window.devicePixelRatio || 1;
    const [left, top, width, height] = bounds.map(value => value / ratio);
    Object.assign(tray.style, {
      left: `${left}px`, top: `${top}px`,
      width: `${width}px`, height: `${height}px`,
    });
  }
  tray.className = 'visible';
  try {
    await initialized;
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    if (current !== id) return;
    const roll = notation(dice);
    if (!box || !roll) throw new Error('Dice unavailable');
    if (width !== scene.clientWidth || height !== scene.clientHeight) {
      width = scene.clientWidth;
      height = scene.clientHeight;
      box.setDimensions({ x: width, y: height });
    }
    const result = await box.roll(roll.input);
    if (current !== id) return;
    const faces = result?.sets.flatMap(set => set.rolls);
    if (faces?.length !== roll.expected.length ||
        faces.some((face, i) => face.sides !== roll.expected[i].sides || face.value !== roll.expected[i].value)) {
      throw new Error('Rendered faces differ from the rules result');
    }
    if (effect === 'positive' || effect === 'negative') tray.classList.add('impact', effect);
    send(`done:${id}`);
  } catch (error) {
    if (current === id) {
      console.warn('Dice Box roll failed', error);
      send(`error:${id}`);
    }
  }
};
window.dndHide = () => {
  current = 0;
  tray.className = '';
  box?.clearDice();
};
