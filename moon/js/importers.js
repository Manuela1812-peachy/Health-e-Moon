// Importação de PDF, DOCX e TXT, tudo dentro do aparelho (nada é enviado para fora).
export async function extractText(file) {
  const name = (file.name || '').toLowerCase();
  if (name.endsWith('.txt') || name.endsWith('.md') || file.type.startsWith('text/')) return readTxt(file);
  if (name.endsWith('.docx')) return readDocx(file);
  if (name.endsWith('.pdf') || file.type === 'application/pdf') return readPdf(file);
  if (name.endsWith('.doc')) throw new Error('Arquivos .doc antigos não são suportados. Salve como .docx, .pdf ou .txt.');
  throw new Error('Formato não suportado. Use PDF, DOCX ou TXT.');
}

async function readTxt(file) {
  const buf = await file.arrayBuffer();
  let t = new TextDecoder('utf-8').decode(buf);
  if ((t.match(/\uFFFD/g) || []).length > 3) t = new TextDecoder('windows-1252').decode(buf);
  return clean(t);
}

// DOCX é um arquivo zip; lemos word/document.xml sem bibliotecas externas.
async function unzip(buf, wanted) {
  const dv = new DataView(buf); let e = buf.byteLength - 22;
  while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('O arquivo DOCX parece corrompido.');
  const count = dv.getUint16(e + 10, true); let p = dv.getUint32(e + 16, true);
  const dec = new TextDecoder();
  for (let i = 0; i < count; i++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true);
    const nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
    const fname = dec.decode(new Uint8Array(buf, p + 46, nl));
    if (fname === wanted) {
      const ln = dv.getUint16(off + 26, true), le = dv.getUint16(off + 28, true);
      const data = new Uint8Array(buf, off + 30 + ln + le, csize);
      if (method === 0) return data;
      if (method === 8) {
        if (!('DecompressionStream' in window)) throw new Error('Este navegador é antigo demais para ler DOCX. Use PDF ou TXT.');
        const s = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
        return new Uint8Array(await new Response(s).arrayBuffer());
      }
      throw new Error('Compressão do DOCX não suportada.');
    }
    p += 46 + nl + xl + cl;
  }
  throw new Error('Não encontrei o texto dentro do DOCX.');
}
async function readDocx(file) {
  const xml = new TextDecoder().decode(await unzip(await file.arrayBuffer(), 'word/document.xml'));
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  const out = [];
  for (const p of doc.getElementsByTagNameNS(W, 'p')) {
    let s = '';
    for (const n of p.getElementsByTagNameNS(W, '*')) {
      if (n.localName === 't') s += n.textContent;
      else if (n.localName === 'tab' && n.parentNode?.localName === 'r') s += '\t';
      else if (n.localName === 'br' || n.localName === 'cr') s += '\n';
    }
    out.push(s);
  }
  return clean(out.join('\n'));
}

let pdfjs;
async function readPdf(file) {
  if (!pdfjs) {
    const base = new URL('../vendor/pdfjs/', import.meta.url).href;
    pdfjs = await import(base + 'pdf.min.mjs');
    pdfjs.GlobalWorkerOptions.workerSrc = base + 'pdf.worker.min.mjs';
  }
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const pages = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const tc = await (await pdf.getPage(i)).getTextContent();
    let s = '', lastY = null;
    for (const it of tc.items) {
      if (!('str' in it)) continue;
      const y = it.transform?.[5];
      if (lastY !== null && Math.abs(y - lastY) > 2) s += '\n';
      s += it.str; if (it.hasEOL) s += '\n'; lastY = y;
    }
    pages.push(s);
  }
  // Tira o número de página solto no alto ou no pé, se ele aparece na maioria das páginas.
  const TOP = /^\s*\d{1,4}\s*\n/, END = /\n\s*\d{1,4}\s*$/;
  for (const re of [TOP, END]) if (pages.length > 3 && pages.filter(s => re.test(s)).length > pages.length * .6) pages.forEach((s, i) => { pages[i] = s.replace(re, re === TOP ? '' : '\n'); });
  const text = clean(pages.join('\n\n'));
  if (text.replace(/\s/g, '').length < 20) throw new Error('Não encontrei texto neste PDF (pode ser uma imagem escaneada). Tente DOCX ou TXT.');
  return text;
}

// Junta linhas quebradas no meio de frases (comum em PDF) e normaliza espaços.
function clean(t) {
  return t.replace(/\r\n?/g, '\n').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n')
    .replace(/([^\n.!?:;”"»\-—])\n(?=[a-zà-ú])/g, '$1 ').trim();
}
