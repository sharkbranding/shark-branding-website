/** Prečíta text z výpisu InBody: PDF (textová vrstva, inak OCR prvej strany) alebo fotka (OCR). Knižnice sa načítajú až pri použití. */
export type Progress = (msg: string, pct?: number) => void;

export async function readInBodyText(file: File, onProgress: Progress = () => {}): Promise<string> {
  const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
  if (isPdf) {
    onProgress('Čítam PDF…');
    const { text, canvas } = await readPdf(file);
    if (text.replace(/\s/g, '').length > 60) return text;
    return ocr(canvas!, onProgress); // naskenované PDF bez textu
  }
  return ocr(await loadImage(file), onProgress);
}

async function readPdf(file: File): Promise<{ text: string; canvas: HTMLCanvasElement | null }> {
  const pdfjs = await import('pdfjs-dist');
  const worker = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
  pdfjs.GlobalWorkerOptions.workerSrc = worker;
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const lines: string[] = [];
  for (let p = 1; p <= Math.min(doc.numPages, 3); p++) {
    const page = await doc.getPage(p);
    const content = await page.getTextContent();
    // poskladať riadky podľa výšky na strane, aby názov a hodnota boli v jednom riadku
    const rows: { y: number; items: { x: number; s: string }[] }[] = [];
    for (const it of content.items as { str: string; transform: number[] }[]) {
      if (!it.str?.trim()) continue;
      const [x, y] = [it.transform[4], it.transform[5]];
      let row = rows.find((r) => Math.abs(r.y - y) < 3);
      if (!row) { row = { y, items: [] }; rows.push(row); }
      row.items.push({ x, s: it.str });
    }
    rows.sort((a, b) => b.y - a.y);
    for (const r of rows) lines.push(r.items.sort((a, b) => a.x - b.x).map((i) => i.s).join(' '));
  }
  const text = lines.join('\n');
  if (text.replace(/\s/g, '').length > 60) return { text, canvas: null };
  const page = await doc.getPage(1);
  const vp = page.getViewport({ scale: 2.5 });
  const canvas = document.createElement('canvas');
  canvas.width = vp.width; canvas.height = vp.height;
  await page.render({ canvasContext: canvas.getContext('2d')!, viewport: vp }).promise;
  return { text, canvas };
}

async function loadImage(file: File): Promise<HTMLCanvasElement> {
  const bmp = await createImageBitmap(file);
  // malé fotky zväčšiť (OCR potrebuje väčšie písmo), veľké zmenšiť
  const scale = Math.min(2.5, 3200 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
  const g = c.getContext('2d')!;
  g.filter = 'grayscale(1) contrast(1.25)';
  g.drawImage(bmp, 0, 0, c.width, c.height);
  return c;
}

async function ocr(canvas: HTMLCanvasElement, onProgress: Progress): Promise<string> {
  onProgress('Pripravujem čítanie textu (prvýkrát to chvíľu trvá)…', 0);
  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker(['slk', 'eng'], 1, {
    logger: (m: { status: string; progress: number }) => { if (m.status === 'recognizing text') onProgress('Čítam údaje z fotky…', Math.round(m.progress * 100)); },
  });
  try {
    const { data } = await worker.recognize(canvas);
    return data.text;
  } finally {
    await worker.terminate();
  }
}
