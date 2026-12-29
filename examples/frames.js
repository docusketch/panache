// Each design owns its own controls. The board only knows the outer bounds.
export const designs = [
  {
    id: 'cover', x: 0, y: 0, width: 480, height: 360,
    html: `<div style="height:100%;box-sizing:border-box;padding:28px;background:#222b26;color:#fffbee;font:16px Arial">
      <label>Edition 01 · Edit the title
        <textarea spellcheck="false" style="display:block;width:100%;height:230px;margin-top:44px;border:0;background:none;color:inherit;font:italic 88px/1 Georgia;letter-spacing:-4px;resize:none">After the&#10;rain</textarea>
      </label></div>`,
  },
  {
    id: 'papers', x: 508, y: 0, width: 270, height: 360,
    html: `<section style="background:#fffbee;color:#202220;font:16px Arial;padding:24px">
      <h2 style="font:36px Georgia;margin:0 0 28px">Paper</h2>
      ${['Ivory', 'Ochre', 'Coral', 'Clay', 'Moss', 'Pine', 'Stone', 'Ink'].map((name, i) => `
        <p style="display:flex;align-items:center;gap:16px"><span style="width:48px;height:48px;background:${['#f1ead5','#efac32','#eb5739','#913f2b','#a1ad7a','#234137','#aaa69d','#222'][i]}"></span>${name}</p>`).join('')}
    </section>`,
  },
  {
    id: 'proof', x: 806, y: 0, width: 232, height: 206,
    html: `<section style="height:100%;box-sizing:border-box;background:#ef643c;padding:22px;color:#171717;font:17px/2 Arial">
      <h2 style="font:36px Georgia;margin:0 0 14px">Proof</h2>
      <label><input type="checkbox"> Review cover</label><br>
      <label><input type="checkbox"> Select paper</label><br>
      <label><input type="checkbox"> Send to print</label>
    </section>`,
  },
]
