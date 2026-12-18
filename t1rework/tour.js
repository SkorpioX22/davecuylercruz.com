import { menus } from './menus.js';

const $ = selector => document.querySelector(selector);
const form = $('form');
const sides = [...document.querySelectorAll('.side')];
const keys = [...document.querySelectorAll('.keys button')];
const apps = Object.keys(menus);
const rows = Object.values(menus);
const gps = 1 + apps.length + rows.flat().length;
const compass = gps + 1;
const actions = ['Previous','Back','Next','Select'];
const lessons = [
  ['Open the launcher', 'Home shows GPS, battery and unread messages. Tap the lower button 2 on the T1 to open your apps.', 2],
  ['Browse your apps', 'Messages is first. Tap 2 to move to Mesh, where you can find nearby nodes.', 2],
  ['Find Navigation', 'Tap 2 once more. The center tile is the app you’ll open.', 2],
  ['Open Navigation', 'Hold 2 until the button fills, then release to select. You can also click Hold · Select below.', 3],
  ['Move down a menu', 'Compass is highlighted. Tap 2 to move down to GPS, where you can check your position.', 2],
  ['Go up one row', 'Tap the upper button 1 to move back to Compass. A short tap moves the highlight without leaving the menu.', 0],
  ['Select Compass', 'Hold 2 and release to open the highlighted tool. Select works the same way in every app.', 3],
  ['Find magnetic north', 'Drag the slider to turn the virtual T1. Watch the needle and heading change. Hold 1 to return to Navigation.', 1],
  ['Return to the launcher', 'You’re back on Compass in the menu. Hold 1 again to return to the Navigation tile.', 1],
  ['Back to Home', 'Hold 1 once more to reach Home. From Home, tapping 1 jumps straight to the last app, Settings.', 1],
];
let step = 0, practice = false, app = 0, row = 0, page = 'home', press;
const range = $('#dial input');

function move(action) {
  const delta = action === 2 ? 1 : -1;
  if (action === 1) {
    page = {home:'home', apps:'home', menu:'apps', compass:'menu', gps:'menu'}[page];
  } else if (page === 'home') {
    page = 'apps';
    app = action === 0 ? apps.length - 1 : 0;
  } else if (page === 'apps') {
    if (action === 3) { page = 'menu'; row = 0; }
    else app = (app + delta + apps.length) % apps.length;
  } else if (page === 'menu') {
    const length = rows[app].length;
    if (action !== 3) row = (row + delta + length) % length;
    else if (app === 2 && row < 2) page = row ? 'gps' : 'compass';
    else return 'Preview only. Try Navigation → Compass or GPS, or hold 1 to go back.';
  } else return 'Hold 1 to return to Navigation.';
}

function screen() {
  const index = {home:0, apps:1+app, menu:1+apps.length+rows.slice(0,app).flat().length+row,
    gps, compass:compass + Number(range.value)/5}[page];
  $('#tour').style.setProperty('--offset', `${100*index/(compass+71)}%`);
  $('#zoom').ariaLabel = {home:'Home',apps:apps[app],menu:`${apps[app]}: ${rows[app][row]}`,
    gps:'GPS position',compass:`Compass: ${range.value} degrees`}[page];
  $('#dial').hidden = page !== 'compass';
}

function render(focus = false) {
  cancel();
  const done = !practice && step === lessons.length;
  $('#lesson').hidden = done;
  $('#finish').hidden = !done;
  $('#count').textContent = practice ? 'Practice' : done ? 'Feedback' : `${step+1} / ${lessons.length}`;
  $('#tour .skip').textContent = done ? 'Go to flashing' : 'Skip to flashing';
  $('.meter div').style.width = `${practice || done ? 100 : (step+1)*100/lessons.length}%`;
  $('#hint').textContent = '';
  if (done) {
    const theme = form.elements.theme.value;
    for (const [id,title,body] of [
      ['bug','Bug','Starting screen:\nTaps and holds:\nExpected:\nWhat opened instead (including any stock UI):\nHow often:'],
      ['idea','Suggestion','What I was trying to do:\nMy suggestion:\nHow it would help:']
    ]) {
      const params = new URLSearchParams({title:`[T1 ${title}] `,body:`SK UI Rework · Meshtastic 2.8.3 · ${theme}\n\n${body}`});
      $('#'+id).href = 'https://github.com/SkorpioX22/davecuylercruz.com/issues/new?' + params;
    }
    $('#finish h2').focus();
    return;
  }
  screen();
  const [title, description, expected] = practice
    ? [$('#zoom').ariaLabel, 'Explore all seven app menus. Try Compass and GPS in Navigation. The other tools are previews.']
    : lessons[step];
  $('#copy h2').textContent = title;
  $('#copy p').textContent = description;
  keys.forEach((key,i) => key.classList.toggle('target',i === expected));
  sides.forEach((side,i) => side.classList.toggle('target',i === Math.floor(expected/2)));
  $('#prev').disabled = !practice && !step;
  $('#prev').textContent = practice ? 'Restart tour' : 'Previous slide';
  $('#next').textContent = practice || step === lessons.length-1 ? 'Finish tour' : 'Next slide';
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
    $('#copy').animate([{opacity:.6,transform:'translateY(7px)'},{opacity:1,transform:'none'}],{duration:180});
  }
  if (focus) $('#copy h2').focus({preventScroll:true});
}

function slide(n, free = false) {
  practice = free;
  step = n;
  page = 'home';
  app = row = 0;
  for (const lesson of lessons.slice(0,n)) move(lesson[2]);
  render();
}
function act(action) {
  if (!practice) {
    const expected = lessons[step][2];
    if (action !== expected) {
      $('#hint').textContent = `That was ${actions[action]}. Try ${keys[expected].textContent} on button ${1+Math.floor(expected/2)}.`;
      return;
    }
    step++;
  }
  const tip = move(action);
  render();
  if (tip) $('#hint').textContent = tip;
}
function cancel() {
  press?.button.classList.remove('pressed');
  press = null;
}
sides.forEach((button,i) => {
  button.oncontextmenu = e => e.preventDefault();
  button.onpointerdown = e => {
    if (press || e.button !== 0) return;
    button.setPointerCapture(e.pointerId);
    press = {button,id:e.pointerId,time:performance.now()};
    button.classList.add('pressed');
  };
  button.onpointerup = e => {
    if (press?.id !== e.pointerId) return;
    const long = performance.now()-press.time >= 500;
    cancel();
    act(i*2 + Number(long));
  };
  button.onlostpointercapture = button.onpointercancel = e => {
    if (e.pointerId === press?.id) cancel();
  };
  button.onclick = e => { if (!e.detail && !e.pointerType) act(i*2); };
});
window.addEventListener('blur',cancel);
keys.forEach((key,i) => key.onclick = () => act(i));
range.oninput = screen;
$('#prev').onclick = () => slide(practice ? 0 : step-1);
$('#next').onclick = () => slide(practice ? lessons.length : step+1);
$('#practice').onclick = () => { slide(0,true); $('#copy h2').focus(); };

function show(mode) {
  cancel();
  const tour = mode === 'tour';
  $('header').hidden = form.hidden = tour;
  $('#tour').hidden = !tour;
  $('#intro').hidden = mode !== 'start';
  $('#picker').hidden = mode !== 'flash';
  $('#installer').hidden = mode !== 'flash';
  if (tour) {
    $('#tour').style.setProperty('--sheet',`url("${form.elements.theme.value}-tour.png")`);
    range.value = 45;
    slide(0);
    $('#copy h2').focus({preventScroll:true});
  } else if (mode === 'flash') {
    $('#installer input').focus({preventScroll:true});
  }
  window.scrollTo(0,0);
}
for (const label of document.querySelectorAll('#picker label')) {
  const input = label.querySelector('input');
  const button = document.createElement('button');
  button.type = 'button';
  button.append(label.querySelector('img').cloneNode(), label.textContent);
  const caption = document.createElement('span');
  caption.textContent = 'Start tour';
  button.append(caption);
  button.onclick = () => {
    input.checked = true;
    input.dispatchEvent(new Event('change', {bubbles:true}));
    show('tour');
  };
  $('#intro .themes').append(button);
}
$('#replay').onclick = $('#restart').onclick = () => show('tour');
$('#change').onclick = () => show('start');
document.querySelectorAll('.skip').forEach(button => button.onclick = () => show('flash'));
$('#replay').hidden = false;
show('start');
