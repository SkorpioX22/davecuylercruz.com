const find = selector => document.querySelector(selector);
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
let current = find('#welcome');

// Existing Kenney CC0 recordings: Interface Sounds and RPG Audio.
const sound = find('#sound');
const cues = ['book_open', 'maximize_004', 'drop_001', 'click_002',
  'back_001', 'confirmation_002', 'book_flip_1', 'glass_001'];
const files = new Map(cues.map(name => [name, fetch(`sounds/${name}.mp3`)
  .then(response => response.arrayBuffer()).catch(() => null)]));
let context;
let output;
let enabled = true;
try { enabled = sessionStorage.getItem('recap-muted') !== 'yes'; } catch {}
sound.setAttribute('aria-pressed', enabled);
sound.hidden = !window.AudioContext;

function unlockAudio() {
  if (!enabled || !window.AudioContext) return;
  if (!context) {
    context = new AudioContext();
    output = context.createGain();
    output.connect(context.destination);
    for (const [name, file] of files) {
      files.set(name, file.then(data => data && context.decodeAudioData(data)).catch(() => null));
    }
  }
  if (context.state !== 'running') context.resume().catch(() => {});
}

async function play(name, volume = .32) {
  if (!context || !enabled || document.hidden) return;
  const scene = current;
  const buffer = await files.get(name);
  if (!buffer || !enabled || scene !== current) return;
  const clip = context.createBufferSource();
  const level = context.createGain();
  level.gain.value = volume;
  clip.buffer = buffer;
  clip.connect(level).connect(output);
  clip.start();
}

sound.onclick = () => {
  enabled = !enabled;
  sound.setAttribute('aria-pressed', enabled);
  try { sessionStorage.setItem('recap-muted', enabled ? 'no' : 'yes'); } catch {}
  unlockAudio();
  if (output) output.gain.value = enabled ? 1 : 0;
  if (enabled) play('click_002');
};

async function enter(scene) {
  const previous = current;
  previous.inert = true;
  current = find(scene);
  current.hidden = false;
  current.inert = false;
  current.classList.add('active');
  current.focus({ preventScroll: true });
  await Promise.allSettled(current.getAnimations().map(animation => animation.finished));
  previous.hidden = true;
  previous.classList.remove('active');
}

// A single static star field drifts as one layer.
const sky = find('.sky');
const stars = document.createElement('canvas');
stars.width = stars.height = 800;
const pen = stars.getContext('2d');
for (let i = 0; i < 390; i++) {
  const x = Math.random() * 800;
  const y = Math.random() * 800;
  const size = Math.random() ** 4 + .35;
  pen.fillStyle = `rgba(255,235,206,${Math.random() * .75 + .25})`;
  pen.beginPath();
  pen.arc(x, y, size, 0, Math.PI * 2);
  pen.fill();
  if (i < 6) {
    pen.fillRect(x - 4, y, 8, .7);
    pen.fillRect(x, y - 6, .7, 12);
  }
}
sky.style.backgroundImage = `url(${stars.toDataURL()})`;

find('#start').onclick = () => {
  find('#beyond').disabled = true;
  enter('#space');
  unlockAudio();
  play('book_open', .55);
  if (!reduced.matches) setTimeout(() => play('maximize_004'), 1650);
  setTimeout(() => { find('#beyond').disabled = false; }, reduced.matches ? 0 : 3650);
};
find('#beyond').onclick = () => {
  enter('#distance');
  play('drop_001');
  rail.focus({ preventScroll: true });
  updateDistance();
};

const rail = find('.rail');
const smile = find('.smile');
const done = find('#done');
smile.append(':');
for (let i = 0; i < 72; i++) {
  const digit = document.createElement('span');
  digit.textContent = '3';
  smile.append(digit);
}
rail.addEventListener('wheel', event => {
  if (event.ctrlKey || Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return;
  event.preventDefault();
  const unit = [1, 24, rail.clientWidth][event.deltaMode];
  rail.scrollLeft += event.deltaY * unit;
}, { passive: false });
let milestone = 0;
let lastTick = -Infinity;
function updateDistance() {
  const max = rail.scrollWidth - rail.clientWidth;
  const fraction = Math.max(0, Math.min(1, rail.scrollLeft / max));
  find('.meter i').style.transform = `scaleX(${fraction})`;
  const step = Math.floor(fraction * 12);
  if (step > milestone && performance.now() - lastTick > 160) {
    play('click_002', .16);
    lastTick = performance.now();
  }
  milestone = Math.max(milestone, step);
  if (rail.scrollLeft >= max - 2) {
    if (done.hidden) play('glass_001', .24);
    find('.prompt p').hidden = true;
    done.hidden = false;
  }
}
rail.onscroll = updateDistance;
rail.onkeydown = event => {
  if (!['PageDown', 'PageUp'].includes(event.key)) return;
  event.preventDefault();
  rail.scrollLeft += rail.clientWidth * (event.key === 'PageDown' ? .9 : -.9);
};
new ResizeObserver(() => {
  if (rail.clientWidth) updateDistance();
}).observe(rail);
done.onclick = () => {
  answers.inert = true;
  enter('#quiz');
  play('book_flip_1', .38);
  setTimeout(() => { answers.inert = false; }, reduced.matches ? 0 : 1500);
};

const statusLine = find('[role=status]');
const answers = find('.answers');
const replies = ['yes, but even more than that...', 'always. try again?', 'you are, but guess again :3'];
answers.querySelectorAll('button').forEach((answer, index) => {
  answer.onclick = () => {
    if (answer.textContent !== 'mommy') {
      play('back_001', .21);
      statusLine.textContent = replies[index];
      if (!reduced.matches) answer.animate(
        [0, -5, 5, -3, 0].map(x => ({ transform: `translateX(${x}px)` })), 320
      );
      return;
    }
    answers.inert = true;
    play('confirmation_002');
    answer.classList.add('correct');
    statusLine.textContent = 'of course, mommy :3';
    if (!reduced.matches) {
      for (let i = 0; i < 14; i++) {
        const spark = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        spark.setAttribute('viewBox', '-24 -24 48 48');
        spark.style.setProperty('--angle', `${i * 360 / 14}deg`);
        spark.append(find(i % 2 ? '#heart' : '#star').cloneNode(true));
        spark.firstChild.removeAttribute('id');
        answer.append(spark);
        spark.onanimationend = () => spark.remove();
      }
    }
    setTimeout(() => enter('#memories'), 1750);
  };
});

const envelope = find('.envelope');
const prints = find('.prints');
const photos = [
  'holding hands', 'our hands making a heart', 'our shoes side by side',
  'smiling together outside', 'our six photo booth poses', 'dancing under blue lights',
  'sharing a table over dessert', 'a selfie on the bus', 'dressed up together',
  'us on a video call'
].map((description, index) => {
  const photo = new Image();
  photo.alt = description;
  photo.draggable = false;
  photo.hidden = true;
  photo.dataset.file = `photos/${index + 1}.webp`;
  prints.append(photo);
  return photo;
});
let picture = 0;
function showPicture(index) {
  if (index < 0 || index >= photos.length) return;
  prints.style.setProperty('--slide', index < picture ? '-32%' : '32%');
  photos[picture].hidden = true;
  picture = index;
  for (const photo of photos.slice(index, index + 2)) {
    if (!photo.src) photo.src = photo.dataset.file;
  }
  photos[index].hidden = false;
  find('.browse output').textContent = `${index + 1} / ${photos.length}`;
  find('#prev').disabled = index === 0;
  find('#next').disabled = index === photos.length - 1;
  if (index === photos.length - 1) find('#gift').hidden = false;
  play('book_flip_1', .24);
}
envelope.onclick = () => {
  envelope.disabled = true;
  envelope.classList.add('unsealed');
  envelope.setAttribute('aria-expanded', 'true');
  find('#memories .hint').hidden = true;
  play('book_open', .5);
  photos[0].src = photos[0].dataset.file;
  setTimeout(() => {
    envelope.hidden = true;
    find('.album').hidden = false;
    showPicture(0);
    prints.focus({preventScroll:true});
  }, reduced.matches ? 0 : 1100);
};
find('#prev').onclick = () => showPicture(picture - 1);
find('#next').onclick = () => showPicture(picture + 1);
document.addEventListener('keydown', event => {
  if (current.id !== 'memories' || find('.album').hidden) return;
  if (event.key === 'ArrowLeft') showPicture(picture - 1);
  if (event.key === 'ArrowRight') showPicture(picture + 1);
});
let startX;
prints.onpointerdown = event => {
  prints.setPointerCapture(event.pointerId);
  startX = event.clientX;
};
prints.onpointerup = event => {
  const dx = event.clientX - startX;
  if (Math.abs(dx) > 32) showPicture(picture - Math.sign(dx));
  else if (Math.abs(dx) < 8) showPicture(picture + 1);
};
find('#gift').onclick = () => {
  enter('#finale');
  play('book_open');
};

const cover = find('.cover');
const wrapper = find('.wrapper');
cover.onclick = () => {
  play('book_flip_1', .55);
  if (!reduced.matches) setTimeout(() => play('glass_001', .26), 1100);
  cover.setAttribute('aria-expanded', 'true');
  cover.inert = true;
  find('.book').classList.add('open');
  find('#finale .hint').hidden = true;
  find('.letter').removeAttribute('aria-hidden');
  setTimeout(() => {
    find('.pocket').inert = false;
    wrapper.focus({preventScroll:true});
  }, reduced.matches ? 0 : 1650);
};
wrapper.onclick = () => {
  wrapper.disabled = true;
  wrapper.setAttribute('aria-expanded', 'true');
  wrapper.classList.add('torn');
  play('book_flip_1', .6);
  setTimeout(() => {
    wrapper.hidden = true;
    find('.traits').hidden = false;
    play('glass_001', .28);
    find('.trait').focus({preventScroll:true});
  }, reduced.matches ? 0 : 750);
  setTimeout(() => {
    find('#again').hidden = false;
  }, reduced.matches ? 0 : 1800);
};
const closeup = find('.closeup');
for (const card of document.querySelectorAll('.trait')) {
  card.onclick = () => {
    const large = card.cloneNode(true);
    large.setAttribute('aria-label', `close ${card.textContent}`);
    closeup.append(large);
    closeup.setAttribute('aria-label', card.textContent);
    closeup.showModal();
    play('drop_001', .28);
  };
}
closeup.onclick = () => closeup.close();
closeup.onclose = () => closeup.querySelector('.trait').remove();
find('#again').onclick = () => location.reload();
