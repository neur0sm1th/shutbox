// The table's QR code (PRD-0002), drawn as an SVG in the game's colors.
import qrcode from "qrcode-generator";

/** An SVG of a QR code for `url`, dark modules on a light card, with a quiet zone. */
export function qrSvg(url: string, size = 200): string {
  const qr = qrcode(0, "M");
  qr.addData(url);
  qr.make();
  const count = qr.getModuleCount();
  const margin = 4;
  const total = count + margin * 2;
  let path = "";
  for (let row = 0; row < count; row++) {
    for (let col = 0; col < count; col++) {
      if (qr.isDark(row, col)) path += `M${col + margin} ${row + margin}h1v1h-1z`;
    }
  }
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" width="${size}" height="${size}" ` +
    `shape-rendering="crispEdges" role="img" aria-label="QR code to join this table">` +
    `<rect width="${total}" height="${total}" fill="#fbf6ec"/><path d="${path}" fill="#1b1410"/></svg>`
  );
}
