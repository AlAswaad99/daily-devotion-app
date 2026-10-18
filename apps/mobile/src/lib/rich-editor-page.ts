/**
 * The page the rich text editor runs in.
 *
 * One page serves both builds: the phone loads it in a web view and the web build in an iframe,
 * so a note behaves the same wherever it is written and there is a single sanitiser to get right.
 * It is a `contenteditable` surface with a small command set — bold, italic, underline, bulleted
 * and numbered lists, one heading level and a quote — and it talks to React Native in JSON:
 *
 *   page → app   ready · change {html} · state {…} · height {v} · caret {top,bottom} · focus · blur
 *   app → page   set {html} · run {name} · focus · theme {vars} · placeholder {text}
 *
 * What it stores is a closed set of tags (see `lib/rich-text.ts`). Anything else — a pasted
 * style, a span a keyboard added, a script in a body that somehow arrived — is dropped when the
 * body is loaded and again when it is read back out, and paste is always plain text.
 *
 * The source below is a string, so it avoids template-literal syntax inside it.
 */

export interface EditorTheme {
  ink: string
  muted: string
  accent: string
  selection: string
}

export interface EditorPageOptions {
  theme: EditorTheme
  placeholder: string
  fontSize: number
}

const SCRIPT = String.raw`
(function () {
  var ed = document.getElementById('ed');
  var timer = null;
  var lastSent = null;
  var saved = null;
  var ALLOWED_RUN = { bold: 1, italic: 1, underline: 1, ul: 1, ol: 1, h2: 1, quote: 1 };

  function send(o) {
    var s = JSON.stringify(o);
    if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(s);
    else if (window.parent !== window) window.parent.postMessage('rte:' + s, '*');
  }

  function esc(t) {
    return t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  var BLOCKS = { p: 1, div: 1, ul: 1, ol: 1, h1: 1, h2: 1, h3: 1, h4: 1, h5: 1, h6: 1, blockquote: 1 };

  /* Inline content: text, line breaks and the three marks. Anything else keeps only its text. */
  function one(c) {
    if (c.nodeType === 3) return esc(c.nodeValue);
    if (c.nodeType !== 1) return '';
    var t = c.tagName.toLowerCase();
    if (t === 'br') return '<br>';
    if (t === 'script' || t === 'style') return '';
    var inner = inline(c);
    /* A mark around nothing but a line break is only a leftover of typing style. */
    var bare = inner.replace(/<br>/g, '') === '';
    if (t === 'b' || t === 'strong') return bare ? inner : '<b>' + inner + '</b>';
    if (t === 'i' || t === 'em') return bare ? inner : '<i>' + inner + '</i>';
    if (t === 'u') return bare ? inner : '<u>' + inner + '</u>';
    if (BLOCKS[t]) return inner + (c.nextSibling ? '<br>' : '');
    return inner;
  }

  function inline(node) {
    var out = '';
    for (var c = node.firstChild; c; c = c.nextSibling) out += one(c);
    return out;
  }

  function item(li) {
    return '<li>' + (inline(li) || '<br>') + '</li>';
  }

  function list(node, tag) {
    var out = '';
    for (var c = node.firstChild; c; c = c.nextSibling) {
      if (c.nodeType === 1 && c.tagName.toLowerCase() === 'li') out += item(c);
    }
    return out ? '<' + tag + '>' + out + '</' + tag + '>' : '';
  }

  /* The editor's root: blocks stay blocks, and loose inline content gathers into a paragraph. */
  function clean(root) {
    var out = '';
    var loose = '';
    function flush() {
      if (loose.replace(/<br>/g, '') !== '') out += '<p>' + loose + '</p>';
      else if (loose !== '') out += '<p><br></p>';
      loose = '';
    }
    for (var c = root.firstChild; c; c = c.nextSibling) {
      var t = c.nodeType === 1 ? c.tagName.toLowerCase() : '';
      if (!BLOCKS[t]) { loose += one(c); continue; }
      flush();
      /* The browser sometimes puts a list inside a paragraph; the list is what is meant. */
      if ((t === 'p' || t === 'div') && c.querySelector('ul,ol,blockquote,h1,h2,h3,h4,h5,h6,p,div')) {
        out += clean(c);
        continue;
      }
      if (t === 'ul' || t === 'ol') out += list(c, t);
      else if (t === 'blockquote') out += '<blockquote>' + (inline(c) || '<br>') + '</blockquote>';
      else if (t === 'p' || t === 'div') out += '<p>' + (inline(c) || '<br>') + '</p>';
      else out += '<h2>' + (inline(c) || '<br>') + '</h2>';
    }
    flush();
    return out;
  }

  function isBlank(html) {
    return html.replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').trim() === '';
  }

  function serialise() {
    var html = clean(ed).replace(/(<p><br><\/p>)+$/, '');
    return isBlank(html) ? '' : html;
  }

  function toDivs(html) {
    return html.replace(/<p>/g, '<div>').replace(/<\/p>/g, '</div>');
  }

  function load(html) {
    var doc = new DOMParser().parseFromString('<body>' + (html || '') + '</body>', 'text/html');
    /* Edited as divs, which every browser turns into lists and headings cleanly; stored as p. */
    ed.innerHTML = toDivs(clean(doc.body)) || '<div><br></div>';
    lastSent = serialise();
    refresh();
  }

  function refresh() {
    ed.classList.toggle('empty', isBlank(ed.innerHTML) && !ed.querySelector('li,blockquote'));
    send({ t: 'height', v: Math.ceil(ed.getBoundingClientRect().height) });
    sendState();
  }

  function block() {
    var sel = window.getSelection();
    var n = sel && sel.anchorNode;
    while (n && n !== ed) {
      if (n.nodeType === 1) {
        var t = n.tagName.toLowerCase();
        if (t === 'h2' || t === 'blockquote' || t === 'li') return t;
      }
      n = n.parentNode;
    }
    return 'p';
  }

  function q(c) {
    try { return document.queryCommandState(c); } catch (e) { return false; }
  }

  function sendState() {
    if (document.activeElement !== ed) return;
    send({
      t: 'state',
      b: q('bold'), i: q('italic'), u: q('underline'),
      ul: q('insertUnorderedList'), ol: q('insertOrderedList'),
      h: block() === 'h2', q: block() === 'blockquote'
    });
  }

  /* Where the caret is, so the screen can scroll to it: the view is a web view the system cannot see into. */
  function sendCaret() {
    if (document.activeElement !== ed) return;
    var sel = window.getSelection();
    if (!sel.rangeCount) return;
    var r = sel.getRangeAt(0).cloneRange();
    r.collapse(false);
    var rect = r.getClientRects()[0];
    if (!rect || (rect.top === 0 && rect.bottom === 0)) {
      var n = r.startContainer;
      rect = (n.nodeType === 1 ? n : n.parentNode).getBoundingClientRect();
    }
    send({ t: 'caret', top: Math.floor(rect.top), bottom: Math.ceil(rect.bottom) });
  }

  function emit(now) {
    if (timer) clearTimeout(timer);
    var go = function () {
      timer = null;
      var html = serialise();
      if (html === lastSent) return;
      lastSent = html;
      send({ t: 'change', html: html });
    };
    if (now) go(); else timer = setTimeout(go, 220);
  }

  function restore() {
    var sel = window.getSelection();
    if (saved && (!sel.rangeCount || !ed.contains(sel.anchorNode))) {
      sel.removeAllRanges();
      sel.addRange(saved);
    }
  }

  function toggleBlock(tag) {
    document.execCommand('formatBlock', false, block() === tag ? '<div>' : '<' + tag + '>');
  }

  /*
   * Block commands rebuild the line, and the browser then puts the caret at its start — or, on an
   * empty line, at the end of the line before it. The caret is kept by planting a marker character
   * at each end of the selection, running the command (which carries the characters along inside
   * whatever it builds), and selecting between them afterwards. A position counted in characters
   * cannot do this: an empty line has none, so its position is also the end of the line above. The
   * markers are private-use characters, which a command treats as text and so never drops, and
   * which also keep an empty line from being empty while the command runs.
   */
  var MARK_FROM = '\uE000';
  var MARK_TO = '\uE001';

  function findMark(ch) {
    var walker = document.createTreeWalker(ed, NodeFilter.SHOW_TEXT);
    var node;
    while ((node = walker.nextNode())) {
      var i = node.nodeValue.indexOf(ch);
      if (i >= 0) return [node, i];
    }
    return null;
  }

  function keepingCaret(change) {
    var sel = window.getSelection();
    var planted = false;
    if (sel.rangeCount && ed.contains(sel.anchorNode) && ed.contains(sel.focusNode)) {
      var range = sel.getRangeAt(0);
      var tail = range.cloneRange();
      tail.collapse(false);
      var to = document.createTextNode(MARK_TO);
      tail.insertNode(to);
      var head = range.cloneRange();
      head.collapse(true);
      var from = document.createTextNode(MARK_FROM);
      head.insertNode(from);
      /* Inserting moved the selection; put it back between the markers for the command to act on. */
      var between = document.createRange();
      between.setStartAfter(from);
      between.setEndBefore(to);
      sel.removeAllRanges();
      sel.addRange(between);
      planted = true;
    }
    change();
    if (!planted) return;
    var a = findMark(MARK_FROM);
    var b = findMark(MARK_TO);
    if (a) a[0].nodeValue = a[0].nodeValue.replace(MARK_FROM, '');
    if (a && b && a[0] === b[0] && a[1] < b[1]) b[1] -= 1;
    if (b) b[0].nodeValue = b[0].nodeValue.replace(MARK_TO, '');
    if (!a || !b) return;
    /*
     * A text node the marker has just emptied is gone, and the caret goes where it was in its
     * parent: a selection inside an empty text node is moved by the browser to the end of the line
     * before, which is the very thing this is here to prevent.
     */
    function resolve(pair) {
      var node = pair[0];
      if (node.nodeValue !== '') return { c: node, o: pair[1], gone: null };
      return { c: node.parentNode, o: Array.prototype.indexOf.call(node.parentNode.childNodes, node), gone: node };
    }
    var rb = resolve(b);
    var ra = resolve(a);
    /* Both markers can sit in one text node, which is then removed once. */
    var both = ra.gone !== null && ra.gone === rb.gone;
    if (rb.gone && rb.gone.parentNode) rb.gone.parentNode.removeChild(rb.gone);
    if (ra.gone && !both && ra.gone.parentNode) {
      ra.gone.parentNode.removeChild(ra.gone);
      if (rb.gone && rb.c === ra.c && rb.o > ra.o) rb.o -= 1;
    }
    /* A line left with nothing in it needs its line break back, or it collapses to nothing. */
    [ra.c, rb.c].forEach(function (el) {
      if (el.nodeType === 1 && el !== ed && !el.firstChild) el.appendChild(document.createElement('br'));
    });
    var r = document.createRange();
    r.setStart(ra.c, ra.o);
    r.setEnd(rb.c, rb.o);
    sel.removeAllRanges();
    sel.addRange(r);
    /* Nothing between the two ends — only a split in the text — is a caret, not a selection. */
    if (r.toString() === '' && !r.collapsed) sel.collapseToStart();
  }

  function inList() {
    return q('insertUnorderedList') || q('insertOrderedList');
  }

  /* One kind of block at a time: leave a list before a heading, and a heading before a list. */
  function plainBlock() {
    var b = block();
    if (b === 'li') document.execCommand(q('insertOrderedList') ? 'insertOrderedList' : 'insertUnorderedList');
    else if (b === 'h2' || b === 'blockquote') document.execCommand('formatBlock', false, '<div>');
  }

  function run(name) {
    if (!ALLOWED_RUN[name]) return;
    ed.focus();
    restore();
    if (name === 'bold') document.execCommand('bold');
    else if (name === 'italic') document.execCommand('italic');
    else if (name === 'underline') document.execCommand('underline');
    else keepingCaret(function () {
      if (name === 'ul' || name === 'ol') {
        if (!inList()) plainBlock();
        document.execCommand(name === 'ul' ? 'insertUnorderedList' : 'insertOrderedList');
      } else {
        var tag = name === 'h2' ? 'h2' : 'blockquote';
        if (inList()) plainBlock();
        toggleBlock(tag);
      }
    });
    refresh();
    emit(false);
  }

  function caretToEnd() {
    var r = document.createRange();
    r.selectNodeContents(ed);
    r.collapse(false);
    var sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(r);
  }

  function theme(v) {
    var s = document.documentElement.style;
    for (var k in v) s.setProperty('--' + k, v[k]);
  }

  function placeholder(text) {
    document.documentElement.style.setProperty('--ph', JSON.stringify(text));
  }

  function onCommand(m) {
    if (m.t === 'set') {
      /* A body that arrives while the person is typing is theirs already; never overwrite it. */
      if (document.activeElement === ed && m.keep) return;
      load(m.html);
    } else if (m.t === 'run') run(m.name);
    else if (m.t === 'focus') { ed.focus(); caretToEnd(); }
    else if (m.t === 'theme') theme(m.vars);
    else if (m.t === 'placeholder') placeholder(m.text);
  }
  window.__cmd = onCommand;
  window.addEventListener('message', function (e) {
    if (typeof e.data !== 'string' || e.data.indexOf('rte:') !== 0) return;
    try { onCommand(JSON.parse(e.data.slice(4))); } catch (err) { /* not for us */ }
  });

  ed.addEventListener('input', function () {
    if (!ed.firstChild) ed.innerHTML = '<div><br></div>';
    refresh();
    sendCaret();
    emit(false);
  });
  ed.addEventListener('focus', function () { send({ t: 'focus' }); sendState(); });
  ed.addEventListener('blur', function () { emit(true); send({ t: 'blur' }); });
  ed.addEventListener('paste', function (e) {
    e.preventDefault();
    var text = (e.clipboardData || window.clipboardData).getData('text/plain');
    document.execCommand('insertText', false, text);
  });
  ed.addEventListener('drop', function (e) { e.preventDefault(); });
  document.addEventListener('selectionchange', function () {
    var sel = window.getSelection();
    if (sel.rangeCount && ed.contains(sel.anchorNode)) {
      saved = sel.getRangeAt(0).cloneRange();
      sendState();
      sendCaret();
    }
  });
  /* The view is taller than the text; a tap on the empty part below it is a tap in the note. */
  document.addEventListener('click', function (e) {
    if (e.target === document.body || e.target === document.documentElement) {
      ed.focus();
      caretToEnd();
    }
  });
  if (window.ResizeObserver) new ResizeObserver(refresh).observe(ed);

  document.execCommand('styleWithCSS', false, false);
  var init = window.__init;
  theme(init.vars);
  placeholder(init.placeholder);
  load('');
  send({ t: 'ready' });
})();
`

/** The editor's whole document, with the first colours and placeholder already in it. */
export function editorPage({ theme, placeholder, fontSize }: EditorPageOptions): string {
  const init = {
    vars: { ink: theme.ink, muted: theme.muted, accent: theme.accent, selection: theme.selection },
    placeholder,
  }
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no">
<style>
  html, body { margin: 0; padding: 0; background: transparent; -webkit-text-size-adjust: 100%; }
  #ed {
    outline: none;
    padding: 12px 14px;
    color: var(--ink);
    caret-color: var(--accent);
    font: ${fontSize}px/1.5 system-ui, -apple-system, "Noto Sans Ethiopic", "Abyssinica SIL", Nyala, sans-serif;
    overflow-wrap: anywhere;
    -webkit-tap-highlight-color: transparent;
  }
  #ed::selection, #ed *::selection { background: var(--selection); }
  #ed p, #ed div { margin: 0 0 0.45em; }
  #ed p:last-child, #ed div:last-child { margin-bottom: 0; }
  #ed h2 { font-size: 1.22em; line-height: 1.3; margin: 0.55em 0 0.3em; font-weight: 700; }
  #ed h2:first-child { margin-top: 0; }
  #ed ul, #ed ol { margin: 0.2em 0 0.45em; padding-left: 1.45em; }
  #ed li { margin: 0.1em 0; }
  #ed blockquote {
    margin: 0.4em 0 0.5em;
    padding: 0.05em 0 0.05em 0.85em;
    border-left: 3px solid var(--accent);
    color: var(--muted);
    font-style: italic;
  }
  #ed.empty > :first-child::before {
    content: var(--ph);
    float: left;
    height: 0;
    color: var(--muted);
    opacity: 0.75;
    pointer-events: none;
  }
</style>
</head>
<body>
<div id="ed" contenteditable="true" spellcheck="true" autocapitalize="sentences"></div>
<script>window.__init = ${JSON.stringify(init).replace(/</g, '\\u003c')};</script>
<script>${SCRIPT}</script>
</body>
</html>`
}
