/** A local, generated sample: the demo never needs to fetch an image. */
export function sampleCanvas(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 1200;
  canvas.height = 800;
  const context = canvas.getContext('2d');
  if (context === null) throw new Error('Canvas 2D is unavailable.');
  const sky = context.createLinearGradient(0, 0, 0, 800);
  sky.addColorStop(0, '#ddd6c4');
  sky.addColorStop(1, '#f4e3c7');
  context.fillStyle = sky;
  context.fillRect(0, 0, 1200, 800);
  context.fillStyle = '#d89866';
  context.beginPath();
  context.arc(850, 225, 90, 0, Math.PI * 2);
  context.fill();
  context.fillStyle = '#c3b49a';
  context.beginPath();
  context.moveTo(0, 440);
  context.bezierCurveTo(400, 250, 600, 530, 1200, 345);
  context.lineTo(1200, 800);
  context.lineTo(0, 800);
  context.fill();
  context.fillStyle = '#9b694e';
  context.beginPath();
  context.moveTo(0, 560);
  context.bezierCurveTo(450, 650, 710, 220, 1200, 490);
  context.lineTo(1200, 800);
  context.lineTo(0, 800);
  context.fill();
  context.fillStyle = '#4d6252';
  context.beginPath();
  context.moveTo(0, 630);
  context.bezierCurveTo(380, 440, 800, 760, 1200, 565);
  context.lineTo(1200, 800);
  context.lineTo(0, 800);
  context.fill();
  return canvas;
}
