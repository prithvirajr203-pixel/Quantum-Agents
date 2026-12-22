const FAMILIES = [
  { name: 'Montserrat', css: "'Montserrat',sans-serif", weight: 800, case: 'none', spacing: '-2.5px', height: 1.02 },
  { name: 'Poppins', css: "'Poppins',sans-serif", weight: 800, case: 'none', spacing: '-2px', height: 1.05 },
  { name: 'Oswald', css: "'Oswald',sans-serif", weight: 700, case: 'uppercase', spacing: '0px', height: 1, scale: 1.08 },
  { name: 'Archivo Black', css: "'Archivo Black',sans-serif", weight: 400, case: 'none', spacing: '-1.5px', height: 1.04 },
  { name: 'Playfair Display', css: "'Playfair Display',serif", weight: 900, case: 'none', spacing: '-1.5px', height: 1.06 },
  { name: 'DM Sans', css: "'DM Sans',sans-serif", weight: 800, case: 'none', spacing: '-1px', height: 1.04 },
  { name: 'Inter', css: "'Inter',sans-serif", weight: 800, case: 'none', spacing: '-1.5px', height: 1.03 },
  { name: 'Poppins ExtraBold', css: "'Poppins ExtraBold','Poppins',sans-serif", weight: 800, case: 'uppercase', spacing: '-.5px', height: 1.02 }
];

const fontByName = name => FAMILIES.find(font => font.name === name);
const makeFont = (id, roles, treatment) => {
  const [heading, body, accent] = roles.map(fontByName);
  return {
    id,
    name: `${heading.name} / ${body.name} / ${accent.name}`,
    hf: heading.css,
    hw: heading.weight,
    hcase: treatment ? treatment.case : heading.case,
    hls: treatment ? treatment.spacing : heading.spacing,
    hlh: treatment ? treatment.height : heading.height,
    scale: heading.scale,
    bf: body.css,
    tf: accent.css,
    cf: accent.css
  };
};

const FONTS = [
  makeFont('montserrat', ['Montserrat', 'Inter', 'Poppins'], null),
  makeFont('poppins', ['Poppins', 'DM Sans', 'Oswald'], null),
  makeFont('oswald', ['Oswald', 'Inter', 'Archivo Black'], null),
  makeFont('archivo', ['Archivo Black', 'DM Sans', 'Montserrat'], null),
  makeFont('playfair', ['Playfair Display', 'DM Sans', 'Inter'], null)
];

const treatments = [
  { case: 'none', spacing: '-2px', height: 1.04 },
  { case: 'uppercase', spacing: '0px', height: 1 },
  { case: 'none', spacing: '-1px', height: 1.06 },
  { case: 'uppercase', spacing: '.5px', height: 1.02 },
  { case: 'none', spacing: '-2.5px', height: 1.02 }
];

const combinations = FAMILIES.map((_, heading) => {
  const options = [];
  for (let body = 0; body < FAMILIES.length; body++) {
    for (let accent = 0; accent < FAMILIES.length; accent++) {
      if (new Set([heading, body, accent]).size === 3) {
        options.push([heading, body, accent].map(index => FAMILIES[index].name));
      }
    }
  }
  return options;
});
const cursors = FAMILIES.map(() => 0);

for (let turn = 0; FONTS.length < 30; turn++) {
  const heading = turn % FAMILIES.length;
  let roles;
  while (cursors[heading] < combinations[heading].length) {
    const candidate = combinations[heading][cursors[heading]++];
    const candidateCss = candidate.map(name => fontByName(name).css).join('|');
    if (!FONTS.some(font => [font.hf, font.bf, font.tf].join('|') === candidateCss)) {
      roles = candidate;
      break;
    }
  }
  if (!roles) continue;
  const index = FONTS.length;
  FONTS.push(makeFont(`font-style-${String(index + 1).padStart(2, '0')}`, roles, treatments[index % treatments.length]));
}

module.exports = { FONTS };
