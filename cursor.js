/* cursor.js — custom hexagonal "node" cursor.
   Follows the pointer; spins a full turn around its own centre on click.
   Uses mix-blend-mode:difference so it reads on every mood (light & dark). */
(function () {
  if (!window.matchMedia || !window.matchMedia('(pointer:fine)').matches) return;

  // hexagon (pointy-top) + a whisker extending off each vertex
  const PATH =
    'M50,24 L72.5,37 L72.5,63 L50,76 L27.5,63 L27.5,37 Z' +   // hexagon
    'M50,24 L62.1,17 ' +     // top        → up-right
    'M27.5,37 L27.5,23 ' +   // upper-left → up
    'M27.5,63 L15.4,56 ' +   // lower-left → left
    'M50,76 L37.9,83 ' +     // bottom     → down-left
    'M72.5,63 L72.5,77 ' +   // lower-right→ down
    'M72.5,37 L84.6,44';     // upper-right→ right

  const SIZE = 32; // on-screen px
  const wrap = document.createElement('div');
  wrap.id = '__node-cursor';
  wrap.style.cssText =
    'position:fixed;left:0;top:0;width:' + SIZE + 'px;height:' + SIZE + 'px;' +
    'pointer-events:none;z-index:2147483647;mix-blend-mode:difference;' +
    'will-change:transform;opacity:0;transition:opacity .18s ease;';
  wrap.innerHTML =
    '<svg width="' + SIZE + '" height="' + SIZE + '" viewBox="0 0 100 100" fill="none" ' +
    'style="display:block;transform-origin:50% 50%;overflow:visible">' +
    '<path d="' + PATH + '" stroke="#ffffff" stroke-width="3.4" ' +
    'stroke-linecap="round" stroke-linejoin="round"></path></svg>';

  function mount() {
    document.documentElement.appendChild(wrap);
    const st = document.createElement('style');
    st.textContent = '*{cursor:none !important}';
    document.head.appendChild(st);
  }
  if (document.body) mount();
  else window.addEventListener('DOMContentLoaded', mount);

  const svg = wrap.firstChild;
  const half = SIZE / 2;
  let raf = 0, x = window.innerWidth / 2, y = window.innerHeight / 2, shown = false;

  function draw() {
    raf = 0;
    wrap.style.transform = 'translate(' + (x - half) + 'px,' + (y - half) + 'px)';
    if (!shown) { shown = true; wrap.style.opacity = '1'; }
  }
  window.addEventListener('mousemove', function (e) {
    x = e.clientX; y = e.clientY;
    if (!raf) raf = requestAnimationFrame(draw);
  }, { passive: true });
  document.addEventListener('mouseleave', function () { wrap.style.opacity = '0'; shown = false; });
  window.addEventListener('blur', function () { wrap.style.opacity = '0'; shown = false; });

  let anim = null;
  window.addEventListener('mousedown', function () {
    if (anim) anim.cancel();
    anim = svg.animate(
      [{ transform: 'rotate(0deg)' }, { transform: 'rotate(360deg)' }],
      { duration: 480, easing: 'cubic-bezier(.45,0,.15,1)' }
    );
  });
})();
