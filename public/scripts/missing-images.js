const fs = require('fs');
const path = require('path');
const { parse } = require('csv-parse/sync');

const CSV_PATH = path.join(__dirname, '..', 'data', 'cards.csv');
const IMAGES_DIR = path.join(__dirname, '..', 'public', 'images');

function slugFromUrl(url){
  try{
    const u = new URL(url);
    const parts = u.pathname.split('/').filter(Boolean);
    return parts[parts.length - 1] || null;
  }catch{
    const parts = String(url).split('/').filter(Boolean);
    return parts[parts.length - 1] || null;
  }
}

function main(){
  const csv = fs.readFileSync(CSV_PATH, 'utf8');
  const rows = parse(csv, { columns: true, skip_empty_lines: true });

  const files = new Set(
    (fs.existsSync(IMAGES_DIR) ? fs.readdirSync(IMAGES_DIR) : [])
      .map(f=>f.toLowerCase())
  );

  const missing = [];
  for(const r of rows){
    const imageFileRaw = r.ImageFile || r.imageFile || r.image_file || null;
    const imageFile = imageFileRaw ? path.basename(String(imageFileRaw)).trim().toLowerCase() : null;

    if(imageFile){
      if(!files.has(imageFile)){
        missing.push({ type: 'ImageFile', value: imageFile });
      }
      continue;
    }

    const slug = slugFromUrl(r.Name);
    if(!slug) continue;

    const candidates = [
      `${slug}.jpg`,
      `${slug}.jpeg`,
      `${slug}.png`,
      `${slug}.webp`,
    ].map(s=>s.toLowerCase());

    if(!candidates.some(c=>files.has(c))){
      missing.push({ type: 'slug', value: slug });
    }
  }

  console.log(`Cards in CSV: ${rows.length}`);
  console.log(`Images found: ${files.size}`);
  console.log(`Missing images: ${missing.length}`);

  if(missing.length){
    console.log('\nFirst 50 missing:');
    for(const m of missing.slice(0,50)){
      console.log(`- (${m.type}) ${m.value}`);
    }
    console.log('\nIf you want custom filenames, add a CSV column named "ImageFile" with e.g. "pikachu-1.png".');
  }
}

main();
