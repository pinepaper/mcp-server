// pinepaper_draw {"width":480,"height":340,"duration":1,"fps":30}
// Made with PinePaper, free and open source: https://github.com/pinepaper/mcp-server
// It is canvas code that uses PinePaper's drawing helpers, so PinePaper is what runs it.
// To change it, give this file to your assistant and ask: "Using PinePaper, make this again with new words or colors."
const INK = '#1f2937';
function draw(ctx, t, { width, height }) {
  ctx.fillStyle = grad(0, 0, 0, height, '#fef9c3', '#fecaca'); ctx.fillRect(0, 0, width, height);
  // sun
  glow(380, 90, 90, '255,170,60', .8); disc(380, 90, 34, '#f59e0b');
  // boat
  poly([[90, 250], [330, 250], [290, 300], [130, 300]], '#b91c1c', false, INK, 4); line([[210, 250], [210, 110]], 8, INK); poly([[222, 120], [222, 236], [320, 236]], '#ffffff', false, INK, 4);
  say('Sail away', 240, 60, 44, '#ffffff', { font: 'Lilita One', edge: INK, drop: true });
}