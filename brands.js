/* =====================================================================
   BRAND SETTINGS — used by both the menu (index.html) and admin (admin.html)

   For each brand:
   - name / tagline: what shows in the brand's header
   - cover: (optional) a banner image shown in the brand's header instead of the logo badge
   - photos: (optional) product photos shown at the bottom of the brand's last section.
     A section line can also have photos:[...] to show them at the bottom of that section.
   - logo: the logo's file name, e.g. 'delighted.png'. Leave '' to show the initials badge.
   - logoBg: (optional) background color behind the logo, e.g. '#000000' for black.
             Leave it out for white.
   - colors: main = bright brand color, dark = header/bars,
             tint = light row stripe, accent = highlight ring, promo = sale price
   - sections: how products are grouped on the menu, in order (from the
     "Brand Subsections" sheet). Each line is:
        header   = the big section bar (e.g. "Sungrown Flower")
        category = the smaller label under it (e.g. "7g Jar")
        sku      = which SKU codes belong there. ^ means "starts with",
                   .* means "anything in between", \. is a dot.
        perBatch = (optional) true lists every batch as its own row, showing the
                   batch number instead of the SKU code. Each batch can then have
                   its own sale price, NEW! marker and Hide in the admin page.
     A product goes in the FIRST section it matches. Products that match no
     section show at the bottom of the brand under "Other products".
   The order of brands here is the order they appear on the page.
   ===================================================================== */
window.MENU_BRANDS = [
  { id:'microbar', name:'Micro Bar', tagline:'Wholesale menu', logo:'Microbarlogo.png', cover:'img/cover-microbar.jpg',
    colors:{ main:'#3FB6C9', dark:'#0D4757', tint:'#EEF9FB', accent:'#F2A541', promo:'#D9822B' },
    sections:[
      { header:'1G AIO',       category:'1G AIO',       sku:/^MB-AIO-(?!LIVE)/, photos:['img/p-mb-aio-1.webp','img/p-mb-aio-2.webp','img/p-mb-aio-3.webp','img/p-mb-aio-4.webp'] },
      { header:'Live 1G AIO',  category:'Live 1G AIO',  sku:/^MB-AIO-LIVE/, photos:['img/p-mb-live-1.webp','img/p-mb-live-2.webp','img/p-mb-live-3.webp'] },
      { header:'1g DUAL',      category:'1g DUAL',      sku:/^MB-DUAL/, photos:['img/p-mb-dual-1.webp','img/p-mb-dual-2.webp','img/p-mb-dual-3.webp','img/p-mb-dual-4.webp'] },
      { header:'1g Cartridge', category:'1g Cartridge', sku:/^MB-510/, photos:['img/p-mb-cart-1.webp','img/p-mb-cart-2.webp','img/p-mb-cart-3.webp','img/p-mb-cart-4.webp'] },
    ] },

  { id:'coastal-sun', name:'Coastal Sun', tagline:'Wholesale menu', logo:'coastal-sun.svg', cover:'img/cover-coastal.jpg',
    colors:{ main:'#E0A458', dark:'#45260F', tint:'#FDF6EC', accent:'#D2553B', promo:'#C2452D' },
    sections:[
      { header:'Sungrown Flower',  category:'7g Infused Flower',         sku:/^SG-.*INF-FLWR-7G/, photos:['img/p-cs-sungrown.webp'] },
      { header:'Sungrown Flower',  category:'28g Flower',                sku:/^SG-(?!.*-PR-).*-28G/ },
      { header:'Sungrown Flower',  category:'7g Jar',                    sku:/^SG-(?!.*-PR-).*-7G-JAR/ },
      { header:'Sungrown Flower',  category:'14pk Prerolls 7g',          sku:/^SG-.*-PR-.*14PK/ },
      { header:'Greenhouse Grown', category:'3.5g Flower',               sku:/^GH-(?!.*-PR-).*-3\.5G/, photos:['img/p-cs-greenhouse.webp'] },
      { header:'Greenhouse Grown', category:'14g Flower',                sku:/^GH-(?!.*-PR-).*-14G/ },
      { header:'Greenhouse Grown', category:'2pk Infused Prerolls 1.5g', sku:/^GH-.*INF-PR-.*2PK/ },
      { header:'Greenhouse Grown', category:'10pk Prerolls 3.5g',        sku:/^GH-.*-PR-.*10PK/ },
    ] },

  { id:'heady-heads', name:'Heady Heads', tagline:'Wholesale menu', logo:'heady-heads.png', logoBg:'#212223', cover:'img/cover-heady.jpg', photos:['img/p-hh.webp'],
    colors:{ main:'#6E56CF', dark:'#2B2165', tint:'#F5F2FE', accent:'#F5C542', promo:'#6E56CF' },
    sections:[
      { header:'Baby Prerolls', category:'7pk Prerolls 3.5g',  sku:/^HH-BPR-3\.5G-7PK/ },
      { header:'Baby Prerolls', category:'14pk Prerolls 7g',   sku:/^HH-BPR-7G-14PK/ },
      { header:'Single',        category:'1g Singles',         sku:/^HH-SPR-1G/ },
      { header:'Whole Flower',  category:'3.5g Flower',        sku:/^HH-(?!BPR|SPR).*3\.5G/ },
      { header:'Whole Flower',  category:'14g Flower',         sku:/^HH-(?!BPR|SPR).*14G/ },
    ] },

  { id:'delighted', name:'Delighted', tagline:'Wholesale menu', logo:'delighted.png', cover:'img/cover-delighted.jpg', photos:['img/p-delighted.webp'],
    colors:{ main:'#D96A9A', dark:'#561C39', tint:'#FDF1F6', accent:'#8ED6BF', promo:'#C2457A' },
    sections:[
      { header:'1 Gram All-In-Ones (AIOs) - Single-Strain Liquid Diamonds',
        category:'1 Gram All-In-Ones (AIOs) - Single-Strain Liquid Diamonds', sku:/^D-AIO-(?!BS-)/ },
      { header:'Flower', category:'3.5g Flower', sku:/^D-F-3\.5-/, perBatch:true },
      { header:'Flower', category:'7g Flower',   sku:/^D-F-7-/, perBatch:true },
      { header:'Flower', category:'14g Flower',  sku:/^D-F-14-/, perBatch:true },
      { header:'Flower', category:'14g Minis',   sku:/^D-FM-14-/, perBatch:true },
    ] },
];

// Products whose SKU code matches this are never shown on the public menu
// (SB34 donation SKUs). Samples and anything under 5¢ are hidden automatically too.
window.MENU_EXCLUDE = /SB34/i;

// Where the admin page saves price changes (your GitHub account / repository).
window.MENU_REPO = { owner:'na075a', name:'legacy-wholesale-menu', branch:'main' };

/* ---------------------------------------------------------------------
   Helpers shared by both pages — no need to edit below this line.
   --------------------------------------------------------------------- */
window.MENU_HELPERS = (() => {
  // Words that are NOT part of a strain name. Anything matching is removed.
  const NOISE = [
    /micro\s*bar™?/gi, /microcart/gi, /coastal\s+sun/gi, /heady\s+heads/gi, /delighted/gi,
    /\bo\s?cal\b/gi, /\bsungrown\b/gi, /\bgreenhouse\b/gi, /\bindoor\b/gi, /\bdiamond\b/gi, /\binfused\b/gi,
    /\bbaby\s+pre-?rolls?\b/gi, /\bsingle\s+pre-?rolls?\b/gi, /\bpre-?rolls?\b/gi, /\bjoints?\b/gi,
    /\bflower\s+minis\b/gi, /\bflowers?\b/gi, /\bminis\b/gi, /\bmylar\b/gi, /\bjar\b/gi,
    /\baio\b/gi, /\ball[- ]in[- ]one\b/gi, /\blive\b/gi, /\bdual\b/gi, /\b510\b/gi, /\bcart(ridge)?s?\b/gi, /\bsampler\b/gi,
    /\bsample\b/gi, /\bsb34\b/gi, /\bdonation\b/gi,
    /\(\s*\d+\s*ct\s*\)/gi, /\b\d+\s*ct\b/gi, /\b\d+(\.\d+)?\s*(g|mg)\b/gi, /\b\d+\s*pk\b/gi,
    /\b(indica|sativa|hybrid)(\s+dominant)?\b/gi, /™|®/g,
  ];
  function strainName(name){
    let s = String(name || '');
    for (const rx of NOISE) s = s.replace(rx, ' ');
    // Split on the separators brands use ("|" and " - "), keep the pieces with words
    const pieces = s.split(/\s*\|\s*|\s+-\s+/).map(p => p.replace(/^[\s\/\-–,:]+|[\s\/\-–,:]+$/g, '').replace(/\s{2,}/g, ' ').trim())
      .filter(p => p && !/^x$/i.test(p));
    return pieces.join(' ').trim() || String(name || '');
  }
  function sectionFor(brand, sku){
    for (const sec of brand.sections || []) if (sec.sku.test(sku.skuCode)) return sec;
    return null;
  }
  return { strainName, sectionFor };
})();
