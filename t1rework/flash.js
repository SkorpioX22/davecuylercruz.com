import { images } from './images.js';

const form = document.querySelector('form');
const flash = form.querySelector('button[type=submit]');
const download = form.querySelector('details button');
const status = form.querySelector('[role=status]');
const direct = typeof window.showDirectoryPicker === 'function';
const colors = {'minimal-dark':'#eeeeee', alpine:'#64e9d2', daylight:'#c9ebef', 'night-red':'#ff8369'};
let busy = false;

function update() {
  const theme = form.elements.theme.value;
  const name = form.querySelector('input:checked[type=radio]').parentElement.textContent;
  document.documentElement.style.setProperty('--accent', colors[theme]);
  form.querySelector('#replay').disabled = busy;
  flash.textContent = busy ? 'Working…' : `${direct ? 'Flash' : 'Download'} ${name}`;
  download.textContent = `Download ${name} UF2`;
  flash.disabled = download.disabled = busy || !form.checkValidity();
}
if (!direct) {
  document.querySelector('#guide').textContent = 'Direct flashing needs desktop Chrome or Edge. Download the UF2 here and follow the manual steps below.';
  download.hidden = true;
  form.querySelector('details').open = true;
}
form.onchange = () => { status.textContent = ''; update(); };
window.addEventListener('pageshow', update);
update();

async function firmware(theme) {
  const response = await fetch(`${theme}.uf2`, {cache:'no-store'});
  if (!response.ok) throw new Error();
  const bytes = await response.arrayBuffer();
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  const hex = Array.from(hash, b => b.toString(16).padStart(2,'0')).join('');
  if (hex !== images[theme].sha256) throw new Error();
  return bytes;
}

async function install(write) {
  if (busy || !form.reportValidity()) return;
  const theme = form.elements.theme.value;
  busy = true;
  update();
  form.querySelectorAll('fieldset').forEach(f => f.disabled = true);
  let failure = 'Could not open the drive. Try the manual install below.';
  let drive;
  try {
    if (write) {
      status.textContent = 'Choose the T1 drive itself, then allow access.';
      drive = await window.showDirectoryPicker({mode:'readwrite'});
      failure = 'Could not verify a T1 boot drive. Choose the drive containing INFO_UF2.TXT.';
      const info = await drive.getFileHandle('INFO_UF2.TXT');
      const file = await info.getFile();
      if (file.size > 16384) throw new Error();
      const text = await file.text();
      if (!/^Board-ID:\s*mesh-node-t1\s*$/im.test(text)) throw new Error();
      failure = 'Unsupported SoftDevice. This build requires S140 6.1.1.';
      if (!/^SoftDevice:\s*S140 6\.1\.1\s*$/im.test(text)) throw new Error();
    }
    status.textContent = 'Verifying firmware…';
    failure = 'Firmware download or checksum failed. Reload and try again.';
    const bytes = await firmware(theme);
    if (!drive) {
      const link = document.createElement('a');
      link.href = URL.createObjectURL(new Blob([bytes]));
      link.download = `SK-T1-2.8.3-${theme}.uf2`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 60000);
      status.textContent = 'Download requested. Follow the manual steps to copy the UF2 to your T1.';
      return;
    }
    failure = 'Cannot create the firmware file. Check drive permissions or use manual install.';
    const target = await drive.getFileHandle('SKT1.UF2', {create:true});
    const stream = await target.createWritable();
    status.textContent = 'Writing firmware. Keep USB connected until the T1 restarts.';
    failure = 'Write unconfirmed. Keep USB connected and check for a restart. If the old firmware remains, use manual install.';
    try {
      await stream.write(bytes);
      await stream.close();
    } catch (error) {
      await stream.abort().catch(() => {});
      throw error;
    }
    status.textContent = 'Transfer complete. Wait for the T1 to restart, then confirm the startup theme.';
  } catch (error) {
    status.textContent = !drive && error.name === 'AbortError' ? 'Drive selection cancelled.' : failure;
  } finally {
    form.querySelectorAll('fieldset').forEach(f => f.disabled = false);
    busy = false;
    update();
  }
}
form.onsubmit = event => { event.preventDefault(); install(direct); };
download.onclick = () => install(false);
