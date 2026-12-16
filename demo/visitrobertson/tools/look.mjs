// The town's look from data/site.json. Either set "palette", "art", "logo" and "themeColour" directly,
// or offer several "palettes" ({ "kloof": { "label", "palette", "art", "logo", "themeColour" } }) and pick one with "paletteChoice".
// An option can be previewed without editing the file: PALETTE=fynbos node tools/build.mjs
export function townLook(site) {
  const pick = process.env.PALETTE || site.paletteChoice;
  const option = site.palettes && pick ? site.palettes[pick] : null;
  if (site.palettes && pick && !option) throw new Error(`data/site.json: paletteChoice "${pick}" is not one of: ${Object.keys(site.palettes).join(', ')}`);
  const o = option || {};
  return {
    name: option ? pick : null,
    palette: o.palette || site.palette,
    art: o.art || site.art,
    logo: { ...site.logo, ...(o.logo || {}) },
    themeColour: o.themeColour || site.themeColour,
  };
}
