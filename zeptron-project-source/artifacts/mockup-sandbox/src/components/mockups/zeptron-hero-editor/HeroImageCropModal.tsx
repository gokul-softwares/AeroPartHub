import { useEffect, useRef, useState } from "react";
import { Check, ImagePlus, Minus, Plus, X } from "lucide-react";
import { useModalFocus } from "./useModalFocus";
import "./hero-dialogs.css";

export default function HeroImageCropModal({ file, onCancel, onApply, onError, aspectRatio = 3, outputWidth = 1920, outputHeight = 640, title = "Crop for the storefront" }: { file: File; onCancel: () => void; onApply: (dataUrl: string) => void; onError: (message: string) => void; aspectRatio?: number; outputWidth?: number; outputHeight?: number; title?: string }) {
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ x: number; y: number; ox: number; oy: number; scaleX: number; scaleY: number } | null>(null);
  const dialogRef = useRef<HTMLElement | null>(null);
  const [decodeError, setDecodeError] = useState("");
  useModalFocus(dialogRef, ".hc-crop-modal .hc-otp-close", onCancel);
  useEffect(() => {
    // Some device providers omit the MIME type. Decode the selected file before
    // accepting it, allowing a supported filename when MIME metadata is absent.
    const supportedType = /^image\/(jpeg|png|webp)$/.test(file.type);
    const genericType = !file.type || file.type === "application/octet-stream";
    if (!supportedType && !(genericType && /\.(jpe?g|png|webp)$/i.test(file.name))) { setDecodeError("Choose a JPG, PNG or WebP image."); return; }
    if (file.size > 5 * 1024 * 1024) { setDecodeError("Image must be 5 MB or smaller."); return; }
    const url = URL.createObjectURL(file), img = new window.Image();
    let cancelled = false;
    img.onload = () => { URL.revokeObjectURL(url); if (!cancelled) setImage(img); };
    img.onerror = () => { URL.revokeObjectURL(url); if (!cancelled) setDecodeError("This image could not be decoded. Try another file."); };
    img.src = url;
    return () => { cancelled = true; URL.revokeObjectURL(url); };
  }, [file]);
  const paint = (canvas: HTMLCanvasElement, outputWidth: number, outputHeight: number) => {
    if (!image) return false;
    canvas.width = outputWidth; canvas.height = outputHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return false;
    const scale = Math.max(canvas.width / image.naturalWidth, canvas.height / image.naturalHeight) * zoom;
    const width = image.naturalWidth * scale, height = image.naturalHeight * scale;
    const maxX = Math.max(0, (width - canvas.width) / 2), maxY = Math.max(0, (height - canvas.height) / 2);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const scaleX = canvas.width / 960, scaleY = canvas.height / (960 / aspectRatio);
    ctx.drawImage(image, (canvas.width - width) / 2 + Math.max(-maxX, Math.min(maxX, offset.x * scaleX)), (canvas.height - height) / 2 + Math.max(-maxY, Math.min(maxY, offset.y * scaleY)), width, height);
    return true;
  };
  useEffect(() => { if (image && canvasRef.current) paint(canvasRef.current, 960, 960 / aspectRatio); }, [image, zoom, offset, aspectRatio]);
  const draw = () => {
    const output = document.createElement("canvas");
    if (!paint(output, outputWidth, outputHeight)) { onError("Canvas image processing is unavailable."); return; }
    try { onApply(output.toDataURL("image/jpeg", .82)); } catch { onError("Could not create a compressed image. Choose a smaller file."); }
  };
  return <div className="hc-otp-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) onCancel(); }}>
    <section ref={dialogRef} tabIndex={-1} className={`hc-crop-modal${aspectRatio === 1 ? " cm-square-crop" : ""}`} role="dialog" aria-modal="true" aria-labelledby="hc-crop-title">
      <header><div><span className="hc-otp-kicker">CAMPAIGN IMAGE</span><h2 id="hc-crop-title">{title}</h2></div><button className="hc-otp-close" onClick={onCancel} aria-label="Cancel crop"><X size={17}/></button></header>
      <p className="hc-crop-intro">Drag to position · {aspectRatio}:1 crop · output {outputWidth} × {outputHeight}</p>
      {decodeError ? <div className="hc-crop-error"><ImagePlus size={20}/>{decodeError}</div> : image ? <div className="hc-crop-viewport" style={{ aspectRatio: `${aspectRatio} / 1` }} onPointerDown={event => { const rect = event.currentTarget.getBoundingClientRect(); drag.current = { x: event.clientX, y: event.clientY, ox: offset.x, oy: offset.y, scaleX: 960 / rect.width, scaleY: (960 / aspectRatio) / rect.height }; event.currentTarget.setPointerCapture(event.pointerId); }} onPointerMove={event => { if (drag.current) setOffset({ x: drag.current.ox + (event.clientX - drag.current.x) * drag.current.scaleX, y: drag.current.oy + (event.clientY - drag.current.y) * drag.current.scaleY }); }} onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }} onLostPointerCapture={() => { drag.current = null; }}>
        <canvas ref={canvasRef} width={960} height={960 / aspectRatio} style={{ width: "100%", height: "100%", objectFit: "contain" }} />
      </div> : <div className="hc-crop-skeleton"><i/><i/><i/></div>}
      <div className="hc-crop-controls"><span>Zoom</span><button aria-label="Zoom out" disabled={!image} onClick={() => setZoom(value => Math.max(1, value - .1))}><Minus size={14}/></button><input aria-label="Zoom" type="range" min="1" max="2.5" step=".05" value={zoom} onChange={event => setZoom(Number(event.target.value))} disabled={!image}/><button aria-label="Zoom in" disabled={!image} onClick={() => setZoom(value => Math.min(2.5, value + .1))}><Plus size={14}/></button><b>{zoom.toFixed(2)}×</b></div>
      <footer><small>{decodeError ? "Select another image to continue." : "Output is compressed and stored in this browser only."}</small><div><button className="hc-btn light" onClick={onCancel}>Cancel</button><button className="hc-btn primary" disabled={!image || !!decodeError} onClick={draw}><Check size={14}/> Use this crop</button></div></footer>
    </section>
  </div>;
}
