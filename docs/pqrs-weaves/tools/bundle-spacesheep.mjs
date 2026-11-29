#!/usr/bin/env node
// bundle-spacesheep.mjs — Builds a single self-contained HTML bundle for spacesheep.dev
// at ~/spacesheep/yaroslavvb/pqrs-weaves/index.html (zero external script/css/CDN links).

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WEAVES_DIR = path.resolve(HERE, '..');
const REPO_ROOT = path.resolve(WEAVES_DIR, '../..');

const DEFAULT_OUT = path.join(os.homedir(), 'spacesheep/yaroslavvb/pqrs-weaves/index.html');
const outArgIdx = process.argv.indexOf('--out');
const OUT_FILE = path.resolve(outArgIdx >= 0 && process.argv[outArgIdx + 1] ? process.argv[outArgIdx + 1] : DEFAULT_OUT);

const GH_PAGES_BASE = 'https://yaroslavvb.github.io/animated-groups-fable/';

function rewriteBackLinks(text, isHtml) {
  let out = text;
  if (isHtml) {
    out = out.replace(/href=(["'])\.\.\/([^"']*)\1/gi, (_, q, rel) => {
      const cleanRel = rel.replace(/^\/+/, '');
      return `href=${q}${GH_PAGES_BASE}${cleanRel}${q}`;
    });
  }
  // Also rewrite topbar relative paths inside bundled JS if created dynamically
  out = out.replace(/(["'`])\.\.\/(index\.html|pqrs-visualizations\/[^"'`]*)\1/g, (_, q, rel) => {
    return `${q}${GH_PAGES_BASE}${rel}${q}`;
  });
  return out;
}

function buildBundle() {
  const htmlPath = path.join(WEAVES_DIR, 'index.html');
  const cssPath = path.join(WEAVES_DIR, 'style.css');
  const appPath = path.join(WEAVES_DIR, 'app.mjs');

  for (const p of [htmlPath, cssPath, appPath]) {
    if (!fs.existsSync(p)) {
      throw new Error(`Missing required source file: ${p}`);
    }
  }

  let html = fs.readFileSync(htmlPath, 'utf8');
  const css = fs.readFileSync(cssPath, 'utf8');

  // Bundle app.mjs via esbuild into an IIFE string
  const tmpJs = path.join(os.tmpdir(), `pqrs-weaves-bundle-${process.pid}.js`);
  try {
    execFileSync(
      'npx',
      ['--yes', 'esbuild', appPath, '--bundle', '--minify', '--format=iife', `--outfile=${tmpJs}`],
      { cwd: REPO_ROOT, stdio: 'pipe', encoding: 'utf8' }
    );
    let bundledJs = fs.readFileSync(tmpJs, 'utf8');
    bundledJs = rewriteBackLinks(bundledJs, false);
    // Prevent premature closing </script> inside string literals
    bundledJs = bundledJs.replace(/<\/script/gi, '<\\/script');

    // Ensure viewport meta tag and Spacesheep canonical URL meta tag exist
    if (!/<meta[^>]+name=["']viewport["']/i.test(html)) {
      html = html.replace(
        /<head[^>]*>/i,
        '$&\n  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">'
      );
    }
    if (!/<meta[^>]+name=["']pqw-canonical-url["']/i.test(html)) {
      html = html.replace(
        /<head[^>]*>/i,
        '$&\n  <meta name="pqw-canonical-url" content="https://spacesheep.dev/@yaroslavvb/pqrs-weaves">'
      );
    }

    // Inline style.css in place of external stylesheet link(s)
    const styleBlock = `<style>\n${css}\n</style>`;
    if (/<link[^>]+rel=["']stylesheet["'][^>]*>/i.test(html)) {
      html = html.replace(/<link[^>]+rel=["']stylesheet["'][^>]*>\s*/gi, () => styleBlock + '\n');
    } else {
      html = html.replace(/<\/head>/i, `${styleBlock}\n</head>`);
    }

    // Remove external module script tags pointing to app.mjs (or local .mjs) and inline the IIFE bundle
    html = html.replace(/<script[^>]+src=["'][^"']*app\.mjs["'][^>]*><\/script>\s*/gi, '');
    const scriptBlock = `<script>\n${bundledJs}\n</script>`;
    if (/<\/body>/i.test(html)) {
      html = html.replace(/<\/body>/i, () => `${scriptBlock}\n</body>`);
    } else {
      html += `\n${scriptBlock}\n`;
    }

    // Rewrite topbar back-links to absolute GitHub Pages URLs
    html = rewriteBackLinks(html, true);

    // Sanity check: zero external stylesheet/script/CDN links
    const extScript = html.match(/<script[^>]+src=/gi);
    const extCss = html.match(/<link[^>]+rel=["']stylesheet["']/gi);
    const cdnRef = html.match(/https?:\/\/(?:cdn\.|unpkg\.com|jsdelivr\.net|cdnjs\.)/gi);
    if (extScript || extCss || cdnRef) {
      throw new Error(
        `Self-contained bundle check failed: extScript=${Boolean(extScript)}, extCss=${Boolean(extCss)}, cdnRef=${Boolean(cdnRef)}`
      );
    }

    fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
    fs.writeFileSync(OUT_FILE, html, 'utf8');
    const kb = (Buffer.byteLength(html, 'utf8') / 1024).toFixed(1);
    console.log(`Bundled self-contained HTML (${kb} KB) -> ${OUT_FILE}`);
  } finally {
    if (fs.existsSync(tmpJs)) fs.unlinkSync(tmpJs);
  }
}

buildBundle();
